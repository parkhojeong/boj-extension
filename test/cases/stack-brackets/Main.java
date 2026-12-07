import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        int t = Integer.parseInt(br.readLine());
        StringBuilder sb = new StringBuilder();
        while (t-- > 0) {
            String line = br.readLine();
            Deque<Character> stack = new ArrayDeque<>();
            boolean ok = true;
            for (char ch : line.toCharArray()) {
                if (ch == '(' || ch == '[') {
                    stack.push(ch);
                } else if (ch == ')' || ch == ']') {
                    if (stack.isEmpty() || stack.pop() != (ch == ')' ? '(' : '[')) {
                        ok = false;
                        break;
                    }
                }
            }
            sb.append(ok && stack.isEmpty() ? "YES" : "NO").append("\n");
        }
        System.out.print(sb);
    }
}
