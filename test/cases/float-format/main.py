n = int(input())
score = list(map(float, input().split()))
avg = sum(score) / n
print(f'{avg:.2f}')
print('%.3f' % (avg / max(score) * 100))
print(f'{n} {n:5d}|{n:<5d}|{n:05d}')
