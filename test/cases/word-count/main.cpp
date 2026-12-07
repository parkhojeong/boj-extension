#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    unordered_map<string, int> count;
    for (int i = 0; i < n; i++) {
        string word;
        cin >> word;
        transform(word.begin(), word.end(), word.begin(), ::tolower);
        count[word]++;
    }
    string best;
    int times = 0;
    for (auto& [word, c] : count) {
        if (c > times || (c == times && word < best)) {
            best = word;
            times = c;
        }
    }
    cout << best << ' ' << times << '\n' << count.size() << '\n';
    return 0;
}
