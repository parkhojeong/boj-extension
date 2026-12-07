import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        int n = Integer.parseInt(br.readLine());
        int[] a = Arrays.stream(br.readLine().split(" ")).mapToInt(Integer::parseInt).toArray();
        Arrays.sort(a);
        int m = Integer.parseInt(br.readLine());
        StringTokenizer st = new StringTokenizer(br.readLine());
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < m; i++) {
            int target = Integer.parseInt(st.nextToken());
            int lo = 0, hi = n - 1;
            boolean found = false;
            while (lo <= hi) {
                int mid = (lo + hi) >>> 1;
                if (a[mid] == target) {
                    found = true;
                    break;
                }
                if (a[mid] < target) lo = mid + 1;
                else hi = mid - 1;
            }
            sb.append(found ? 1 : 0).append('\n');
        }
        System.out.print(sb);
    }
}
