n = int(input())
a = [0] * n
print('before')
a[n] = 1  # out of bounds
print(a[0])
