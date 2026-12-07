#include <iostream>
using namespace std;

int main() {
    cout << "start" << endl;
    volatile long long x = 0;
    while (true) x++;
}
