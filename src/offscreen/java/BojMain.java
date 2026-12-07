import java.io.ByteArrayInputStream;

// Entry point: feeds the input to BojIO.in, runs the user's Main and reports how it ended
// on the last line of stderr ("\u0000exit <status>"), after an uncaught exception's name.
public class BojMain {
    public static void main(String[] args) {
        BojIO.in = new ByteArrayInputStream(BojIO.utf8(args[0]));
        int status = 0;
        try {
            Main.main(new String[0]);
        } catch (BojIO.Exit e) {
            status = e.status;
        } catch (Throwable t) {
            System.out.flush();
            System.err.println("Exception in thread \"main\" " + t);
            status = 1;
        }
        System.out.flush();
        System.err.print("\u0000exit " + status);
        System.err.flush();
    }
}
