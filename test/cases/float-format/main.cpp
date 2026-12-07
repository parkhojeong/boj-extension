#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    vector<double> score(n);
    double sum = 0, mx = 0;
    for (double& s : score) {
        cin >> s;
        sum += s;
        mx = max(mx, s);
    }
    cout << fixed << setprecision(2) << sum / n << '\n';
    printf("%.3f\n", sum / n / mx * 100);
    printf("%d %5d|%-5d|%05d\n", n, n, n, n);
    return 0;
}
