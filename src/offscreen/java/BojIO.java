import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.io.Writer;

// Stands in for the parts of System this runtime lacks. The user's source is rewritten to
// use it (see java-rewrite.js):
//   System.in   -> BojIO.in      the input, handed to BojMain as an argument
//   System.exit -> BojIO.exit
//   System.out used as a byte stream (new BufferedOutputStream(System.out), System.out.write)
//               -> BojIO.rawOut  the runtime's System.out can only print text
//   new PrintWriter(...) -> BojIO.printWriter(...)
public class BojIO {
    public static InputStream in = new ByteArrayInputStream(new byte[0]);

    // Decodes the bytes written to it (UTF-8, possibly split across writes) and prints them.
    public static final OutputStream rawOut = new OutputStream() {
        private int pending;      // code point being assembled
        private int missing;      // continuation bytes still expected

        private void decode(int b, StringBuilder text) {
            b &= 0xff;
            if (missing > 0 && (b & 0xc0) == 0x80) {
                pending = (pending << 6) | (b & 0x3f);
                if (--missing == 0) {
                    if (pending >= 0x10000) {
                        pending -= 0x10000;
                        text.append((char) (0xd800 + (pending >> 10))).append((char) (0xdc00 + (pending & 0x3ff)));
                    } else {
                        text.append((char) pending);
                    }
                }
                return;
            }
            missing = 0;
            if (b < 0x80) {
                text.append((char) b);
            } else if (b < 0xe0) {
                pending = b & 0x1f;
                missing = 1;
            } else if (b < 0xf0) {
                pending = b & 0x0f;
                missing = 2;
            } else {
                pending = b & 0x07;
                missing = 3;
            }
        }

        @Override
        public void write(int b) {
            StringBuilder text = new StringBuilder(1);
            decode(b, text);
            System.out.print(text);
        }

        @Override
        public void write(byte[] bytes, int offset, int count) {
            StringBuilder text = new StringBuilder(count);
            for (int i = 0; i < count; i++) {
                decode(bytes[offset + i], text);
            }
            System.out.print(text);
        }

        @Override
        public void flush() {
            System.out.flush();
        }
    };

    public static PrintWriter printWriter(OutputStream out) {
        return new PrintWriter(new OutputStreamWriter(out));
    }

    public static PrintWriter printWriter(OutputStream out, boolean autoFlush) {
        return new PrintWriter(new OutputStreamWriter(out), autoFlush);
    }

    public static PrintWriter printWriter(Writer out) {
        return new PrintWriter(out);
    }

    public static PrintWriter printWriter(Writer out, boolean autoFlush) {
        return new PrintWriter(out, autoFlush);
    }

    // UTF-8 by hand: the runtime's charset encoders do not work here.
    public static byte[] utf8(String text) {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(text.length() + 16);
        for (int i = 0; i < text.length(); i++) {
            int c = text.charAt(i);
            if (c >= 0xd800 && c < 0xdc00 && i + 1 < text.length()) {
                c = 0x10000 + ((c - 0xd800) << 10) + (text.charAt(++i) - 0xdc00);
            }
            if (c < 0x80) {
                out.write(c);
            } else if (c < 0x800) {
                out.write(0xc0 | (c >> 6));
                out.write(0x80 | (c & 0x3f));
            } else if (c < 0x10000) {
                out.write(0xe0 | (c >> 12));
                out.write(0x80 | ((c >> 6) & 0x3f));
                out.write(0x80 | (c & 0x3f));
            } else {
                out.write(0xf0 | (c >> 18));
                out.write(0x80 | ((c >> 12) & 0x3f));
                out.write(0x80 | ((c >> 6) & 0x3f));
                out.write(0x80 | (c & 0x3f));
            }
        }
        return out.toByteArray();
    }

    public static String fromUtf8(byte[] bytes, int length) {
        StringBuilder text = new StringBuilder(length);
        for (int i = 0; i < length;) {
            int b = bytes[i++] & 0xff;
            int c;
            if (b < 0x80) {
                c = b;
            } else if (b < 0xe0 && i < length) {
                c = ((b & 0x1f) << 6) | (bytes[i++] & 0x3f);
            } else if (b < 0xf0 && i + 1 < length) {
                c = ((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
            } else if (i + 2 < length) {
                c = ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
            } else {
                c = '?';
            }
            if (c >= 0x10000) {
                c -= 0x10000;
                text.append((char) (0xd800 + (c >> 10))).append((char) (0xdc00 + (c & 0x3ff)));
            } else {
                text.append((char) c);
            }
        }
        return text.toString();
    }

    public static void exit(int status) {
        throw new Exit(status);
    }

    // An Error, so that a program's own catch (Exception e) does not swallow it.
    public static class Exit extends Error {
        public final int status;

        Exit(int status) {
            super("exit " + status);
            this.status = status;
        }
    }
}
