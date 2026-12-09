# Try single taps on lines 4, 5, and 7.
# Double-tap line number 7 to select the if/else block on lines 6–9.
def group_totals(groups):
    totals = []
    for group in groups:
        if group:
            total = sum(group)
        else:
            total = 0
        totals.append(total)
    return totals


def larger_than(values, threshold):
    result = []
    for value in values:
        if value > threshold:
            result.append(value)
    return result


# Try a tap on the second statement on this line.
subtotal = 1; adjustment = 2

print(group_totals([[1, 2], [], [4]]))
print(larger_than([1, 4, 7], 3))
