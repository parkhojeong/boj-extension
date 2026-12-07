import sys
input = sys.stdin.readline

pairs = {')': '(', ']': '['}
for _ in range(int(input())):
    stack = []
    ok = True
    for ch in input().rstrip('\n'):
        if ch in '([':
            stack.append(ch)
        elif ch in pairs:
            if not stack or stack.pop() != pairs[ch]:
                ok = False
                break
    print('YES' if ok and not stack else 'NO')
