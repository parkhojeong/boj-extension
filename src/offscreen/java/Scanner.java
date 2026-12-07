import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.NoSuchElementException;

// A small java.util.Scanner replacement (the runtime's class library has none): tokens
// separated by whitespace, plus nextLine.
public class Scanner implements AutoCloseable {
    private final InputStream in;
    private final byte[] buffer = new byte[1 << 16];
    private int length;
    private int position;

    public Scanner(InputStream in) {
        this.in = in;
    }

    public Scanner(InputStream in, String charsetName) {
        this(in);
    }

    public Scanner(String source) {
        this(new java.io.ByteArrayInputStream(BojIO.utf8(source)));
    }

    private int peek() {
        if (position == length) {
            try {
                length = in.read(buffer, 0, buffer.length);
            } catch (IOException e) {
                length = -1;
            }
            position = 0;
            if (length <= 0) {
                length = 0;
                return -1;
            }
        }
        return buffer[position] & 0xff;
    }

    private static boolean isSpace(int c) {
        return c == ' ' || c == '\n' || c == '\r' || c == '\t' || c == '\f' || c == 0x0b;
    }

    private void skipSpaces() {
        for (int c = peek(); c != -1 && isSpace(c); c = peek()) {
            position++;
        }
    }

    private String decode(java.io.ByteArrayOutputStream bytes) {
        return BojIO.fromUtf8(bytes.toByteArray(), bytes.size());
    }

    public boolean hasNext() {
        skipSpaces();
        return peek() != -1;
    }

    public String next() {
        skipSpaces();
        if (peek() == -1) {
            throw new NoSuchElementException();
        }
        java.io.ByteArrayOutputStream token = new java.io.ByteArrayOutputStream();
        for (int c = peek(); c != -1 && !isSpace(c); c = peek()) {
            token.write(c);
            position++;
        }
        return decode(token);
    }

    public boolean hasNextLine() {
        return peek() != -1;
    }

    public String nextLine() {
        if (peek() == -1) {
            throw new NoSuchElementException("No line found");
        }
        java.io.ByteArrayOutputStream line = new java.io.ByteArrayOutputStream();
        for (int c = peek(); c != -1; c = peek()) {
            position++;
            if (c == '\n') {
                break;
            }
            if (c == '\r') {
                if (peek() == '\n') {
                    position++;
                }
                break;
            }
            line.write(c);
        }
        return decode(line);
    }

    // The next token without consuming it, or null at the end of input.
    private String peekToken() {
        skipSpaces();
        if (peek() == -1) {
            return null;
        }
        // Tokens longer than what is left in the buffer are rare; read ahead by copying.
        int savedPosition = position;
        java.io.ByteArrayOutputStream token = new java.io.ByteArrayOutputStream();
        while (position < length && !isSpace(buffer[position] & 0xff)) {
            token.write(buffer[position++]);
        }
        position = savedPosition;
        return decode(token);
    }

    private String numberToken() {
        try {
            return next();
        } catch (NoSuchElementException e) {
            throw e;
        }
    }

    public int nextInt() {
        String token = numberToken();
        try {
            return Integer.parseInt(token);
        } catch (NumberFormatException e) {
            throw new InputMismatchException("For input string: \"" + token + "\"");
        }
    }

    public long nextLong() {
        String token = numberToken();
        try {
            return Long.parseLong(token);
        } catch (NumberFormatException e) {
            throw new InputMismatchException("For input string: \"" + token + "\"");
        }
    }

    public double nextDouble() {
        String token = numberToken();
        try {
            return Double.parseDouble(token);
        } catch (NumberFormatException e) {
            throw new InputMismatchException("For input string: \"" + token + "\"");
        }
    }

    public float nextFloat() {
        return (float) nextDouble();
    }

    public short nextShort() {
        return (short) nextInt();
    }

    public byte nextByte() {
        return (byte) nextInt();
    }

    public boolean nextBoolean() {
        String token = next();
        if (token.equalsIgnoreCase("true")) {
            return true;
        }
        if (token.equalsIgnoreCase("false")) {
            return false;
        }
        throw new InputMismatchException(token);
    }

    public BigInteger nextBigInteger() {
        return new BigInteger(next());
    }

    public BigDecimal nextBigDecimal() {
        return new BigDecimal(next());
    }

    public boolean hasNextInt() {
        String token = peekToken();
        if (token == null) {
            return false;
        }
        try {
            Integer.parseInt(token);
            return true;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    public boolean hasNextLong() {
        String token = peekToken();
        if (token == null) {
            return false;
        }
        try {
            Long.parseLong(token);
            return true;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    public boolean hasNextDouble() {
        String token = peekToken();
        if (token == null) {
            return false;
        }
        try {
            Double.parseDouble(token);
            return true;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    @Override
    public void close() {
    }
}

// java.util.InputMismatchException is missing from the class library too.
class InputMismatchException extends NoSuchElementException {
    InputMismatchException(String message) {
        super(message);
    }
}
