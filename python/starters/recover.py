def recover(oracle) -> int:
    # A dict with the facts. It is free.
    game = oracle.info(None)
    n = game["order"]  # k: 1 to n - 1
    budget = game["budget"]  # additions
    # G and Q are labels: random names
    # that stand for two points.
    G, Q = game["G"], game["Q"]
    # add gives the label of a + b. Each
    # call spends 1 of the budget.
    P = oracle.add({"a": G, "b": G})
    # Now P is 2·G. Equal points have
    # equal labels, so compare with ==.
    if P == Q:
        return 2
    # TODO: search for k with k·G = Q.
    return 1
