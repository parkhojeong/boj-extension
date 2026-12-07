#include <bits/stdc++.h>
using namespace std;

int parent[1000001];

int find(int x) { return parent[x] == x ? x : parent[x] = find(parent[x]); }

int main() {
    int n, m;
    scanf("%d %d", &n, &m);
    iota(parent, parent + n + 1, 0);
    while (m--) {
        int op, a, b;
        scanf("%d %d %d", &op, &a, &b);
        a = find(a), b = find(b);
        if (op == 0) parent[a] = b;
        else puts(a == b ? "YES" : "NO");
    }
    return 0;
}
