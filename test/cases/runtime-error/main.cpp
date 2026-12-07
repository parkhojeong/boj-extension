#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    cout << "before" << endl;
    volatile int zero = 0;
    cout << n / zero << endl; // division by zero
    return 0;
}
