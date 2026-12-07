import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;

// Replacement for String.format / printf (the runtime's formatter fails on %f and %n).
// Supports %d %s %S %c %b %f %e %x %X %o %n %% with the flags - 0 + space , ( # and
// width / precision, which covers what contest solutions use.
public class BojFormat {
    public static String format(String format, Object... args) {
        StringBuilder out = new StringBuilder();
        int next = 0;
        int n = format.length();
        for (int i = 0; i < n; i++) {
            char ch = format.charAt(i);
            if (ch != '%') {
                out.append(ch);
                continue;
            }
            int start = i++;
            // argument index: digits followed by $
            int index = -1;
            int digitsEnd = i;
            while (digitsEnd < n && Character.isDigit(format.charAt(digitsEnd))) {
                digitsEnd++;
            }
            if (digitsEnd < n && digitsEnd > i && format.charAt(digitsEnd) == '$') {
                index = Integer.parseInt(format.substring(i, digitsEnd)) - 1;
                i = digitsEnd + 1;
            }
            boolean left = false;
            boolean zero = false;
            boolean plus = false;
            boolean space = false;
            boolean comma = false;
            boolean alternate = false;
            boolean parentheses = false;
            for (; i < n; i++) {
                char f = format.charAt(i);
                if (f == '-') {
                    left = true;
                } else if (f == '0') {
                    zero = true;
                } else if (f == '+') {
                    plus = true;
                } else if (f == ' ') {
                    space = true;
                } else if (f == ',') {
                    comma = true;
                } else if (f == '#') {
                    alternate = true;
                } else if (f == '(') {
                    parentheses = true;
                } else {
                    break;
                }
            }
            int width = 0;
            while (i < n && Character.isDigit(format.charAt(i))) {
                width = width * 10 + (format.charAt(i++) - '0');
            }
            int precision = -1;
            if (i < n && format.charAt(i) == '.') {
                precision = 0;
                i++;
                while (i < n && Character.isDigit(format.charAt(i))) {
                    precision = precision * 10 + (format.charAt(i++) - '0');
                }
            }
            if (i >= n) {
                throw new IllegalArgumentException("Bad format: " + format.substring(start));
            }
            char conversion = format.charAt(i);
            if (conversion == 'n') {
                out.append('\n');
                continue;
            }
            if (conversion == '%') {
                pad(out, "%", width, left, false);
                continue;
            }
            if (index < 0) {
                index = next++;
            }
            if (index >= args.length) {
                throw new IllegalArgumentException("Format specifier '" + format.substring(start, i + 1) + "' has no argument");
            }
            Object arg = args[index];
            String text;
            boolean numeric = false;
            switch (conversion) {
                case 'd': {
                    numeric = true;
                    BigInteger value = integer(arg, format.substring(start, i + 1));
                    String digits = value.abs().toString();
                    if (comma) {
                        digits = group(digits);
                    }
                    text = sign(value.signum() < 0, plus, space, parentheses) + digits + (parentheses && value.signum() < 0 ? ")" : "");
                    break;
                }
                case 'x':
                case 'X':
                case 'o': {
                    numeric = true;
                    int radix = conversion == 'o' ? 8 : 16;
                    if (arg instanceof Integer || arg instanceof Short || arg instanceof Byte) {
                        int v = ((Number) arg).intValue();
                        text = radix == 8 ? Integer.toOctalString(v) : Integer.toHexString(v);
                    } else if (arg instanceof Long) {
                        long v = (Long) arg;
                        text = radix == 8 ? Long.toOctalString(v) : Long.toHexString(v);
                    } else {
                        text = integer(arg, format.substring(start, i + 1)).toString(radix);
                    }
                    if (alternate) {
                        text = (radix == 8 ? "0" : "0x") + text;
                    }
                    if (conversion == 'X') {
                        text = text.toUpperCase();
                    }
                    break;
                }
                case 'f':
                case 'e':
                case 'E': {
                    numeric = true;
                    text = floating(arg, conversion, precision < 0 ? 6 : precision, plus, space, comma, parentheses,
                            format.substring(start, i + 1));
                    break;
                }
                case 'c':
                    text = arg == null ? "null" : arg instanceof Integer
                            ? new String(Character.toChars((Integer) arg)) : String.valueOf(arg);
                    break;
                case 'b':
                case 'B':
                    text = arg == null ? "false" : arg instanceof Boolean ? String.valueOf(arg) : "true";
                    if (conversion == 'B') {
                        text = text.toUpperCase();
                    }
                    break;
                case 's':
                case 'S':
                    text = String.valueOf(arg);
                    if (precision >= 0 && precision < text.length()) {
                        text = text.substring(0, precision);
                    }
                    if (conversion == 'S') {
                        text = text.toUpperCase();
                    }
                    break;
                default:
                    throw new IllegalArgumentException("Unknown format conversion: " + conversion);
            }
            pad(out, text, width, left, zero && numeric);
        }
        return out.toString();
    }

    private static BigInteger integer(Object arg, String specifier) {
        if (arg instanceof BigInteger) {
            return (BigInteger) arg;
        }
        if (arg instanceof Long || arg instanceof Integer || arg instanceof Short || arg instanceof Byte) {
            return BigInteger.valueOf(((Number) arg).longValue());
        }
        throw new IllegalArgumentException(specifier + " != " + String.valueOf(arg));
    }

    private static String sign(boolean negative, boolean plus, boolean space, boolean parentheses) {
        if (negative) {
            return parentheses ? "(" : "-";
        }
        return plus ? "+" : space ? " " : "";
    }

    private static String group(String digits) {
        StringBuilder grouped = new StringBuilder();
        for (int i = 0; i < digits.length(); i++) {
            if (i > 0 && (digits.length() - i) % 3 == 0) {
                grouped.append(',');
            }
            grouped.append(digits.charAt(i));
        }
        return grouped.toString();
    }

    private static String floating(Object arg, char conversion, int precision, boolean plus, boolean space,
            boolean comma, boolean parentheses, String specifier) {
        BigDecimal value;
        if (arg instanceof Double || arg instanceof Float) {
            double d = ((Number) arg).doubleValue();
            if (Double.isNaN(d)) {
                return "NaN";
            }
            if (Double.isInfinite(d)) {
                return d > 0 ? (plus ? "+Infinity" : "Infinity") : "-Infinity";
            }
            // Java formats the shortest decimal that identifies the double, not its exact value.
            value = new BigDecimal(Double.toString(Math.abs(d)));
            boolean negative = d < 0 || (d == 0 && 1 / d < 0);
            return sign(negative, plus, space, parentheses) + digits(value, conversion, precision, comma)
                    + (parentheses && negative ? ")" : "");
        }
        if (arg instanceof BigDecimal) {
            value = (BigDecimal) arg;
            boolean negative = value.signum() < 0;
            return sign(negative, plus, space, parentheses) + digits(value.abs(), conversion, precision, comma)
                    + (parentheses && negative ? ")" : "");
        }
        throw new IllegalArgumentException(specifier + " != " + String.valueOf(arg));
    }

    private static String digits(BigDecimal value, char conversion, int precision, boolean comma) {
        if (conversion == 'f') {
            String plain = value.setScale(precision, RoundingMode.HALF_UP).toPlainString();
            if (!comma) {
                return plain;
            }
            int dot = plain.indexOf('.');
            return dot < 0 ? group(plain) : group(plain.substring(0, dot)) + plain.substring(dot);
        }
        int exponent = 0;
        if (value.signum() != 0) {
            exponent = value.precision() - value.scale() - 1;
            value = value.movePointLeft(exponent).setScale(precision, RoundingMode.HALF_UP);
            if (value.compareTo(BigDecimal.TEN) >= 0) {
                value = value.movePointLeft(1).setScale(precision, RoundingMode.HALF_UP);
                exponent++;
            }
        } else {
            value = value.setScale(precision, RoundingMode.HALF_UP);
        }
        String mantissa = value.toPlainString();
        int magnitude = Math.abs(exponent);
        String text = mantissa + "e" + (exponent < 0 ? "-" : "+") + (magnitude < 10 ? "0" : "") + magnitude;
        return conversion == 'E' ? text.toUpperCase() : text;
    }

    private static void pad(StringBuilder out, String text, int width, boolean left, boolean zero) {
        int missing = width - text.length();
        if (missing <= 0) {
            out.append(text);
        } else if (left) {
            out.append(text);
            for (int i = 0; i < missing; i++) {
                out.append(' ');
            }
        } else if (zero) {
            int signLength = !text.isEmpty() && "+- (".indexOf(text.charAt(0)) >= 0 ? 1 : 0;
            out.append(text, 0, signLength);
            for (int i = 0; i < missing; i++) {
                out.append('0');
            }
            out.append(text, signLength, text.length());
        } else {
            for (int i = 0; i < missing; i++) {
                out.append(' ');
            }
            out.append(text);
        }
    }
}
