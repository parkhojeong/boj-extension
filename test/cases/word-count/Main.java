import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        int n = Integer.parseInt(br.readLine().trim());
        Map<String, Integer> count = new HashMap<>();
        for (int i = 0; i < n; i++) {
            String word = br.readLine().trim().toLowerCase();
            count.put(word, count.getOrDefault(word, 0) + 1);
        }
        List<Map.Entry<String, Integer>> entries = new ArrayList<>(count.entrySet());
        entries.sort((a, b) -> {
            if (!a.getValue().equals(b.getValue())) return b.getValue() - a.getValue();
            return a.getKey().compareTo(b.getKey());
        });
        Map.Entry<String, Integer> best = entries.get(0);
        System.out.println(best.getKey() + " " + best.getValue());
        System.out.println(count.size());
    }
}
