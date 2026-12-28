def recover(oracle) -> int:
    game = oracle.info(None)
    G, Q = game["G"], game["Q"]
    budget = game["budget"]
    P, k = G, 1
    # Add G again and again: P = k·G.
    while P != Q:
        # k - 1 additions are used now.
        if k > budget:
            return 1  # no more: a guess
        P = oracle.add({"a": P, "b": G})
        k += 1
    return k
