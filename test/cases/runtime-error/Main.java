import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int[] a = new int[n];
        System.out.println("before");
        a[n] = 1; // out of bounds
        System.out.println(a[0]);
    }
}
