import sys
from collections import deque
input = sys.stdin.readline

n, m = map(int, input().split())
grid = [input().strip() for _ in range(n)]
dist = [[0] * m for _ in range(n)]
dist[0][0] = 1
queue = deque([(0, 0)])
while queue:
    r, c = queue.popleft()
    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nr, nc = r + dr, c + dc
        if 0 <= nr < n and 0 <= nc < m and grid[nr][nc] == '1' and not dist[nr][nc]:
            dist[nr][nc] = dist[r][c] + 1
            queue.append((nr, nc))
print(dist[n - 1][m - 1] or -1)
