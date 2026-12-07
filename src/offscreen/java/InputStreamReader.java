import java.io.IOException;
import java.io.InputStream;
import java.io.Reader;

// Replacement for java.io.InputStreamReader (the runtime's charset decoders do not work
// here): decodes UTF-8 by hand.
public class InputStreamReader extends Reader {
    private final InputStream in;
    private final byte[] buffer = new byte[1 << 16];
    private int length;
    private int position;
    private int pendingLowSurrogate = -1;

    public InputStreamReader(InputStream in) {
        this.in = in;
    }

    public InputStreamReader(InputStream in, String charsetName) {
        this(in);
    }

    public InputStreamReader(InputStream in, java.nio.charset.Charset charset) {
        this(in);
    }

    private int nextByte() throws IOException {
        if (position == length) {
            length = in.read(buffer, 0, buffer.length);
            position = 0;
            if (length <= 0) {
                length = 0;
                return -1;
            }
        }
        return buffer[position++] & 0xff;
    }

    private int continuation() throws IOException {
        int b = nextByte();
        return b == -1 ? 0 : b & 0x3f;
    }

    @Override
    public int read(char[] target, int offset, int count) throws IOException {
        if (count == 0) {
            return 0;
        }
        int written = 0;
        while (written < count) {
            if (pendingLowSurrogate != -1) {
                target[offset + written++] = (char) pendingLowSurrogate;
                pendingLowSurrogate = -1;
                continue;
            }
            // After the first character, only take what is already buffered.
            if (written > 0 && position == length) {
                break;
            }
            int b = nextByte();
            if (b == -1) {
                break;
            }
            int c;
            if (b < 0x80) {
                c = b;
            } else if (b < 0xe0) {
                c = ((b & 0x1f) << 6) | continuation();
            } else if (b < 0xf0) {
                c = ((b & 0x0f) << 12) | (continuation() << 6) | continuation();
            } else {
                c = ((b & 0x07) << 18) | (continuation() << 12) | (continuation() << 6) | continuation();
            }
            if (c >= 0x10000) {
                c -= 0x10000;
                target[offset + written++] = (char) (0xd800 + (c >> 10));
                pendingLowSurrogate = 0xdc00 + (c & 0x3ff);
            } else {
                target[offset + written++] = (char) c;
            }
        }
        return written == 0 ? -1 : written;
    }

    @Override
    public boolean ready() throws IOException {
        return pendingLowSurrogate != -1 || position < length || in.available() > 0;
    }

    @Override
    public void close() throws IOException {
        in.close();
    }
}
