#include <stdio.h>

int main(void) {
    int n;
    scanf("%d", &n);
    double sum = 0, max = 0;
    for (int i = 0; i < n; i++) {
        double s;
        scanf("%lf", &s);
        sum += s;
        if (s > max) max = s;
    }
    printf("%.2f\n", sum / n);
    printf("%.3f\n", sum / n / max * 100);
    printf("%d %5d|%-5d|%05d\n", n, n, n, n);
    return 0;
}
