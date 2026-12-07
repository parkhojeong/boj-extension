import java.io.*;
import java.util.*;

public class Main {
    static final int[] DR = {1, -1, 0, 0};
    static final int[] DC = {0, 0, 1, -1};

    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        StringTokenizer st = new StringTokenizer(br.readLine());
        int n = Integer.parseInt(st.nextToken());
        int m = Integer.parseInt(st.nextToken());
        char[][] grid = new char[n][];
        for (int i = 0; i < n; i++) grid[i] = br.readLine().toCharArray();

        int[][] dist = new int[n][m];
        Queue<int[]> queue = new LinkedList<>();
        queue.add(new int[]{0, 0});
        dist[0][0] = 1;
        while (!queue.isEmpty()) {
            int[] cur = queue.poll();
            for (int d = 0; d < 4; d++) {
                int r = cur[0] + DR[d];
                int c = cur[1] + DC[d];
                if (r < 0 || c < 0 || r >= n || c >= m) continue;
                if (grid[r][c] == '0' || dist[r][c] != 0) continue;
                dist[r][c] = dist[cur[0]][cur[1]] + 1;
                queue.add(new int[]{r, c});
            }
        }
        System.out.println(dist[n - 1][m - 1] == 0 ? -1 : dist[n - 1][m - 1]);
    }
}
