import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        double[] score = new double[n];
        double max = 0, sum = 0;
        for (int i = 0; i < n; i++) {
            score[i] = sc.nextDouble();
            max = Math.max(max, score[i]);
            sum += score[i];
        }
        System.out.printf("%.2f\n", sum / n);
        System.out.println(String.format("%.3f", sum / n / max * 100));
        System.out.printf("%d %5d|%-5d|%05d%n", n, n, n, n);
    }
}
