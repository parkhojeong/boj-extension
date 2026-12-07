import sys
input = sys.stdin.readline

n, m = map(int, input().split())
parent = list(range(n + 1))


def find(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x


out = []
for _ in range(m):
    op, a, b = map(int, input().split())
    a, b = find(a), find(b)
    if op == 0:
        parent[a] = b
    else:
        out.append('YES' if a == b else 'NO')
print('\n'.join(out))
