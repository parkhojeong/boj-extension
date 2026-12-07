// Code completion cases for test/run.mjs. "|" marks the cursor.
//   expect: names that must be offered (null: nothing may be offered at all)
//   absent: names that must not be offered      first: the name that must come first
const BITS = '#include <bits/stdc++.h>\nusing namespace std;\n';
const main = (body) => `${BITS}int main() {\n${body}\n}\n`;

export default [
  { name: 'vector-members', language: 'C++17', code: main('    vector<int> v;\n    v.|'),
    expect: ['push_back', 'pop_back', 'size', 'empty', 'begin', 'end', 'back', 'clear', 'resize', 'emplace_back'], absent: ['push', 'first'] },
  { name: 'vector-prefix', language: 'C++17', code: main('    vector<int> v;\n    v.pu|'), expect: ['push_back'], absent: ['pop_back', 'size'] },
  { name: 'string-members', language: 'C++17', code: main('    string s;\n    s.|'), expect: ['size', 'length', 'substr', 'find', 'push_back', 'c_str'] },
  { name: 'map-members', language: 'C++17', code: main('    map<string, int> m;\n    m.|'), expect: ['find', 'count', 'insert', 'erase', 'begin', 'lower_bound'] },
  { name: 'priority-queue', language: 'C++17', code: main('    priority_queue<pair<int, int>> pq;\n    pq.|'), expect: ['push', 'pop', 'top', 'empty', 'size'], absent: ['c', 'comp'] },
  { name: 'pair-in-range-for', language: 'C++17', code: main('    vector<pair<int, string>> v;\n    for (auto& p : v) p.|'), expect: ['first', 'second'] },
  { name: 'element-of-container', language: 'C++17', code: main('    vector<vector<int>> g(3);\n    g[0].|'), expect: ['push_back', 'size'] },
  { name: 'struct-fields', language: 'C++17', code: `${BITS}struct Edge { int to; long long cost; };\nint main() {\n    Edge e;\n    e.|\n}\n`, expect: ['to', 'cost'], absent: ['Edge'] },
  { name: 'pointer-arrow', language: 'C++17', code: `${BITS}struct Node { int key; Node* left; Node* right; };\nint main() {\n    Node* root = nullptr;\n    root->|\n}\n`, expect: ['key', 'left', 'right'] },
  { name: 'scope', language: 'C++17', code: main('    size_t n = string::|'), expect: ['npos'] },
  { name: 'locals-and-globals', language: 'C++17', code: `${BITS}int visited_count;\nint main() {\n    int visited_local = 0;\n    vis|\n}\n`, expect: ['visited_count', 'visited_local'] },
  { name: 'std-algorithms', language: 'C++17', code: main('    lower|'), expect: ['lower_bound'] },
  { name: 'std-sort-first', language: 'C++17', code: main('    so|'), expect: ['sort', 'sort_heap'], first: 'sort' },
  { name: 'broken-code-above', language: 'C++17', code: main('    int x = 3\n    vector<int> v;\n    v.|'), expect: ['push_back'] },
  { name: 'unfinished-code-below', language: 'C++17', code: `${BITS}int main() {\n    string s;\n    if (s.|\n    for (int i = 0; i <\n`, expect: ['empty', 'size'] },
  { name: 'without-bits-header', language: 'C++17', code: '#include <iostream>\n#include <queue>\nusing namespace std;\nint main() {\n    queue<int> q;\n    q.|\n}\n', expect: ['push', 'pop', 'front', 'empty'] },
  { name: 'c-string-functions', language: 'C11', code: '#include <stdio.h>\n#include <string.h>\nint main(void) {\n    strl|\n}\n', expect: ['strlen'] },
  { name: 'c-struct', language: 'C11', code: '#include <stdio.h>\nstruct point { int x, y; };\nint main(void) {\n    struct point p;\n    p.|\n}\n', expect: ['x', 'y'] },
  { name: 'not-for-python', language: 'Python 3', code: 'import sys\nsys.|', expect: null },
  { name: 'not-for-java', language: 'Java 11', code: 'public class Main {\n    public static void main(String[] args) {\n        System.|\n    }\n}\n', expect: null },
];
