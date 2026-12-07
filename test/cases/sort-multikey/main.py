import sys
input = sys.stdin.readline

n = int(input())
people = []
for _ in range(n):
    name, age, score = input().split()
    people.append((name, int(age), int(score)))
people.sort(key=lambda p: (-p[2], p[1], p[0]))
print('\n'.join(f'{name} {score}' for name, _, score in people))
