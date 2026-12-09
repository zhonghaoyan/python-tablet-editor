def positive_totals(groups):
    totals = []
    for group in groups:
        total = 0
        for number in group:
            if number > 0:
                total += number
        totals.append(total)
    return totals


print(positive_totals([[1, -2, 3], [4, -5]]))
