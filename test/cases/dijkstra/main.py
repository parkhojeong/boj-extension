import sys
import heapq
input = sys.stdin.readline

v, e = map(int, input().split())
start = int(input())
adj = [[] for _ in range(v + 1)]
for _ in range(e):
    a, b, w = map(int, input().split())
    adj[a].append((b, w))
INF = float('inf')
dist = [INF] * (v + 1)
dist[start] = 0
heap = [(0, start)]
while heap:
    d, u = heapq.heappop(heap)
    if d > dist[u]:
        continue
    for nxt, w in adj[u]:
        if d + w < dist[nxt]:
            dist[nxt] = d + w
            heapq.heappush(heap, (d + w, nxt))
for i in range(1, v + 1):
    print('INF' if dist[i] == INF else dist[i])
