#include <bits/stdc++.h>
using namespace std;

int main() {
    int m, n;
    scanf("%d %d", &m, &n);
    vector<bool> composite(n + 1, false);
    for (long long i = 2; i * i <= n; i++) {
        if (composite[i]) continue;
        for (long long j = i * i; j <= n; j += i) composite[j] = true;
    }
    for (int i = max(m, 2); i <= n; i++) {
        if (!composite[i]) printf("%d\n", i);
    }
    return 0;
}
