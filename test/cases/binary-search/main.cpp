#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    vector<int> a(n);
    for (int& x : a) cin >> x;
    sort(a.begin(), a.end());
    int m;
    cin >> m;
    while (m--) {
        int target;
        cin >> target;
        cout << binary_search(a.begin(), a.end(), target) << '\n';
    }
    return 0;
}
