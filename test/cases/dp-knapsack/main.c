#include <stdio.h>

int dp[100001];

int main(void) {
    int n, k;
    scanf("%d %d", &n, &k);
    for (int i = 0; i < n; i++) {
        int w, v;
        scanf("%d %d", &w, &v);
        for (int j = k; j >= w; j--) {
            if (dp[j - w] + v > dp[j]) dp[j] = dp[j - w] + v;
        }
    }
    printf("%d\n", dp[k]);
    return 0;
}
