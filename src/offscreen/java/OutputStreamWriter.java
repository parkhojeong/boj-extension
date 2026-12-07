import java.io.IOException;
import java.io.OutputStream;
import java.io.Writer;

// Replacement for java.io.OutputStreamWriter (the runtime's charset encoders do not work
// here): encodes UTF-8 by hand.
public class OutputStreamWriter extends Writer {
    private final OutputStream out;

    public OutputStreamWriter(OutputStream out) {
        this.out = out;
    }

    public OutputStreamWriter(OutputStream out, String charsetName) {
        this(out);
    }

    public OutputStreamWriter(OutputStream out, java.nio.charset.Charset charset) {
        this(out);
    }

    @Override
    public void write(char[] source, int offset, int count) throws IOException {
        byte[] bytes = BojIO.utf8(new String(source, offset, count));
        out.write(bytes, 0, bytes.length);
    }

    @Override
    public void flush() throws IOException {
        out.flush();
    }

    @Override
    public void close() throws IOException {
        out.flush();
    }
}
