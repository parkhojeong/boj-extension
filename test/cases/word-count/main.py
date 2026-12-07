import sys
from collections import Counter
input = sys.stdin.readline

n = int(input())
count = Counter(input().strip().lower() for _ in range(n))
word, times = min(count.items(), key=lambda kv: (-kv[1], kv[0]))
print(word, times)
print(len(count))
