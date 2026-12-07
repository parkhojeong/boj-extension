import sys
from itertools import accumulate
input = sys.stdin.readline

n, m = map(int, input().split())
prefix = [0] + list(accumulate(map(int, input().split())))
out = []
for _ in range(m):
    i, j = map(int, input().split())
    out.append(prefix[j] - prefix[i - 1])
sys.stdout.write('\n'.join(map(str, out)) + '\n')
