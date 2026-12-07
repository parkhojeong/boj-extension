#include <bits/stdc++.h>
using namespace std;

int main() {
    int t;
    cin >> t;
    cin.ignore();
    while (t--) {
        string line;
        getline(cin, line);
        stack<char> st;
        bool ok = true;
        for (char ch : line) {
            if (ch == '(' || ch == '[') st.push(ch);
            else if (ch == ')' || ch == ']') {
                if (st.empty() || st.top() != (ch == ')' ? '(' : '[')) {
                    ok = false;
                    break;
                }
                st.pop();
            }
        }
        cout << (ok && st.empty() ? "YES" : "NO") << '\n';
    }
    return 0;
}
