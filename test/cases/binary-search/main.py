import sys
from bisect import bisect_left
input = sys.stdin.readline

n = int(input())
a = sorted(map(int, input().split()))
m = int(input())
out = []
for target in map(int, input().split()):
    i = bisect_left(a, target)
    out.append('1' if i < n and a[i] == target else '0')
print('\n'.join(out))
