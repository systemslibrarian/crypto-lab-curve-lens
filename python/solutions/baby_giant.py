import math


def recover(oracle) -> int:
    game = oracle.info(None)
    G, Q = game["G"], game["Q"]
    n = game["order"]
    left = game["budget"]

    def add(a, b):
        # One addition, and count it.
        nonlocal left
        left -= 1
        pair = {"a": a, "b": b}
        return oracle.add(pair)

    # m baby steps, at most about √n.
    # Building m·G needs no more than
    # 2·log2(n) additions. The giant
    # steps get the rest.
    spare = left - 2 * n.bit_length()
    root = math.isqrt(n) + 1
    m = min(root, spare // 2)

    # Baby steps: remember the j that
    # belongs to the label of Q + j·G.
    P = Q
    baby = {Q: 0}
    for j in range(1, m):
        P = add(P, G)
        baby[P] = j

    # Build M = m·G. For each bit of m
    # after the first: double, and add G
    # when the bit is 1.
    M = G
    for bit in bin(m)[3:]:
        M = add(M, M)
        if bit == "1":
            M = add(M, G)

    # Giant steps: R = i·M = i·m·G.
    R, i = M, 1
    while R not in baby:
        if left == 0:
            return 1  # no more: a guess
        R = add(R, M)
        i += 1
    # i·m·G is Q + j·G, and Q is k·G.
    # So k = i·m - j.
    j = baby[R]
    return i * m - j
