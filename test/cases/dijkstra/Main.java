import java.io.*;
import java.util.*;

public class Main {
    static final int INF = Integer.MAX_VALUE;

    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        BufferedWriter bw = new BufferedWriter(new OutputStreamWriter(System.out));
        StringTokenizer st = new StringTokenizer(br.readLine());
        int v = Integer.parseInt(st.nextToken());
        int e = Integer.parseInt(st.nextToken());
        int start = Integer.parseInt(br.readLine().trim());
        List<List<int[]>> adj = new ArrayList<>();
        for (int i = 0; i <= v; i++) adj.add(new ArrayList<>());
        for (int i = 0; i < e; i++) {
            st = new StringTokenizer(br.readLine());
            int a = Integer.parseInt(st.nextToken());
            int b = Integer.parseInt(st.nextToken());
            int w = Integer.parseInt(st.nextToken());
            adj.get(a).add(new int[]{b, w});
        }
        int[] dist = new int[v + 1];
        Arrays.fill(dist, INF);
        dist[start] = 0;
        PriorityQueue<int[]> pq = new PriorityQueue<>((x, y) -> Integer.compare(x[1], y[1]));
        pq.offer(new int[]{start, 0});
        while (!pq.isEmpty()) {
            int[] cur = pq.poll();
            if (cur[1] > dist[cur[0]]) continue;
            for (int[] next : adj.get(cur[0])) {
                int nd = cur[1] + next[1];
                if (nd < dist[next[0]]) {
                    dist[next[0]] = nd;
                    pq.offer(new int[]{next[0], nd});
                }
            }
        }
        for (int i = 1; i <= v; i++) {
            bw.write(dist[i] == INF ? "INF" : String.valueOf(dist[i]));
            bw.newLine();
        }
        bw.flush();
        bw.close();
    }
}
