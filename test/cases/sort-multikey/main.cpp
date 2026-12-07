#include <bits/stdc++.h>
using namespace std;

struct Person {
    string name;
    int age, score;
};

int main() {
    int n;
    cin >> n;
    vector<Person> people(n);
    for (auto& p : people) cin >> p.name >> p.age >> p.score;
    sort(people.begin(), people.end(), [](const Person& a, const Person& b) {
        return tie(b.score, a.age, a.name) < tie(a.score, b.age, b.name);
    });
    for (auto& p : people) cout << p.name << ' ' << p.score << '\n';
    return 0;
}
