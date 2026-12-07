m, n = map(int, input().split())
sieve = [True] * (n + 1)
sieve[0] = sieve[1] = False
for i in range(2, int(n ** 0.5) + 1):
    if sieve[i]:
        for j in range(i * i, n + 1, i):
            sieve[j] = False
print('\n'.join(str(i) for i in range(m, n + 1) if sieve[i]))
