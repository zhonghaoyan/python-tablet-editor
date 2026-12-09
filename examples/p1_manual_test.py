def describe(first, second, third=3):
    score = first + second
    score = score * third
    return score


def total_positive(values):
    total = 0
    for value in values:
        if value > 0:
            total += value
        else:
            total += 0
    return total


before = 10
middle = 20
after = 30
copy_here = 0
left = 1; right = 2

print(describe(1, 2))
print(total_positive([-1, 2, 4]))
