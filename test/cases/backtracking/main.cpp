#include <bits/stdc++.h>
using namespace std;

int n, m;
int picked[9];
bool used[9];

void go(int depth) {
    if (depth == m) {
        for (int i = 0; i < m; i++) cout << picked[i] << (i + 1 < m ? ' ' : '\n');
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

int main() {
    cin >> n >> m;
    go(0);
    return 0;
}
