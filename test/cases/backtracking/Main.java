import java.util.*;

public class Main {
    static int n, m;
    static int[] picked;
    static boolean[] used;
    static StringBuilder sb = new StringBuilder();

    static void go(int depth) {
        if (depth == m) {
            for (int i = 0; i < m; i++) sb.append(picked[i]).append(i + 1 < m ? " " : "\n");
            return;
        }
        for (int i = 1; i <= n; i++) {
            if (used[i]) continue;
            used[i] = true;
            picked[depth] = i;
            go(depth + 1);
            used[i] = false;
        }
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        n = sc.nextInt();
        m = sc.nextInt();
        picked = new int[m];
        used = new boolean[n + 1];
        go(0);
        System.out.print(sb);
    }
}
