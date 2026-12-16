import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

globalThis.window = globalThis;
const moduleSource = await readFile(
  new URL("./ffish.js", import.meta.url),
  "utf8",
);
const moduleUrl = `data:text/javascript;base64,${Buffer.from(moduleSource).toString("base64")}`;
const initFfish = (await import(moduleUrl)).default;
const wasmBinary = await readFile(new URL("./ffish.wasm", import.meta.url));
const ffish = await initFfish({
  wasmBinary,
  locateFile: () => "ffish.wasm",
  print: () => {},
  printErr: () => {},
});
ffish.loadVariantConfig(
  await readFile(new URL("../../src/variants.ini", import.meta.url), "utf8"),
);
ffish.loadVariantConfig(`
[crossboard-convert:crossboard-pure]
capturesToHandAsBlack = q:g

[crossboard-remove:crossboard-pure]
capturesToHandRemoveBlack = q

[crossboard-open-files:crossboard-pure]
dropNoDoubled = f

[crossboard-fortress:crossboard-pure]
dropRegionBlackPawn = *5 *6 *7 *8 *9
dropRegionBlackKnight = *5 *6 *7 *8 *9
dropRegionBlackBishop = *5 *6 *7 *8 *9
dropRegionBlackRook = *5 *6 *7 *8 *9
dropRegionBlackQueen = *5 *6 *7 *8 *9

[crossboard-pawn-none:crossboard-pure]
promotionPieceTypesBlack = -
dropRegionBlackPawn = *3 *4 *5 *6 *7 *8 *9
`);

function afterMove(variant, fen, move) {
  const board = new ffish.Board(variant, fen);
  assert.equal(board.push(move), true, `${variant} should accept ${move}`);
  const result = board.fen();
  board.delete();
  return result;
}

assert.equal(
  afterMove(
    "crossboard-pure",
    "4k4/9/9/9/f8/9/9/9/R3K4[] w - - 0 1",
    "a1a5",
  ),
  "4k4/9/9/9/R8/9/9/9/4K4[] b - - 0 1",
  "chess captures must not create a dead white hand",
);

assert.match(
  afterMove(
    "crossboard-pure",
    "t3k4/9/9/9/P8/9/9/9/4K4[] b - - 0 1",
    "a9a5",
  ),
  /\[p\]/,
  "shogi captures must enter the black hand",
);

assert.match(
  afterMove(
    "crossboard-convert",
    "t3k4/9/9/9/Q8/9/9/9/4K4[] b - - 0 1",
    "a9a5",
  ),
  /\[g\]/,
  "captured queens must be convertible to gold",
);

assert.match(
  afterMove(
    "crossboard-remove",
    "t3k4/9/9/9/Q8/9/9/9/4K4[] b - - 0 1",
    "a9a5",
  ),
  /\[\]/,
  "captured queens must be removable",
);

{
  const board = new ffish.Board(
    "crossboard-fortress",
    "8k/9/9/9/9/9/9/9/K8[gp] b - - 0 1",
  );
  const moves = new Set(board.legalMoves().split(" "));
  assert.equal(
    moves.has("G@e4"),
    true,
    "native shogi and converted-gold drops must remain unrestricted",
  );
  assert.equal(moves.has("P@e4"), false, "chess drops must respect the preset zone");
  assert.equal(moves.has("P@e5"), true, "chess drops must enter on the preset boundary");
  board.delete();
}

{
  const board = new ffish.Board(
    "crossboard-pure",
    "8k/9/9/9/9/9/9/9/K8[p] b - - 0 1",
  );
  const moves = new Set(board.legalMoves().split(" "));
  assert.equal(moves.has("P@e2"), true, "promotable dropped pawns may land on rank 2");
  assert.equal(moves.has("P@e3"), true, "promotable dropped pawns may land on rank 3");
  board.delete();
}

{
  const board = new ffish.Board(
    "crossboard-pawn-none",
    "8k/9/9/9/9/9/9/9/K8[p] b - - 0 1",
  );
  const moves = new Set(board.legalMoves().split(" "));
  assert.equal(moves.has("P@e2"), false, "non-promoting dropped pawns cannot dead-drop");
  assert.equal(moves.has("P@e3"), true, "non-promoting dropped pawns may land on rank 3");
  board.delete();
}

{
  const board = new ffish.Board(
    "crossboard-pure",
    "8k/9/9/9/9/4p4/9/9/K8[] b - - 0 1",
  );
  const pawnMoves = board
    .legalMoves()
    .split(" ")
    .filter((move) => move.startsWith("e4"));
  assert.deepEqual(
    pawnMoves,
    ["e4e3"],
    "dropped chess pawns must not promote before rank 1",
  );
  board.delete();
}

{
  const board = new ffish.Board(
    "crossboard-pure",
    "4k4/9/9/9/9/pf7/9/9/4K4[pf] b - - 0 1",
  );
  const moves = new Set(board.legalMoves().split(" "));
  assert.equal(moves.has("P@a5"), false, "chess-pawn nifu must be enforced");
  assert.equal(moves.has("F@b5"), false, "shogi-pawn nifu must be enforced");
  assert.equal(moves.has("P@c5"), true);
  assert.equal(moves.has("F@c5"), true);
  board.delete();
}

{
  const board = new ffish.Board(
    "crossboard-open-files",
    "4k4/9/9/9/9/pf7/9/9/4K4[pf] b - - 0 1",
  );
  assert.equal(
    board.legalMoves().split(" ").includes("P@a5"),
    true,
    "chess-pawn nifu must be configurable independently",
  );
  board.delete();
}

{
  const nativeBoard = new ffish.Board(
    "crossboard-pure",
    "9/9/9/9/9/2a6/9/2k6/K8[f] b - - 0 1",
  );
  assert.equal(
    nativeBoard.legalMoves().split(" ").includes("F@a2"),
    false,
    "shogi pawn-drop mate must be illegal",
  );
  nativeBoard.delete();

  const chessBoard = new ffish.Board(
    "crossboard-open-files",
    "9/9/9/9/9/2a6/9/2k6/K8[p] b - - 0 1",
  );
  assert.equal(
    chessBoard.legalMoves().split(" ").includes("P@b2"),
    false,
    "chess pawn-drop mate must be illegal",
  );
  chessBoard.delete();
}

{
  const board = new ffish.Board("crossboard-pure");
  const move = board.bestMove(1, 0, -20);
  assert.ok(move);
  assert.equal(board.legalMoves().split(" ").includes(move), true);
  const candidates = board.candidateMoves(1, 0, 8).split("\n");
  assert.ok(candidates.length > 1, "candidate search must return alternatives");
  for (const candidate of candidates) {
    const [candidateMove, scoreType, score, ...extra] = candidate.split(" ");
    assert.equal(
      extra.length,
      0,
      "candidate rows must contain move, score type, and score",
    );
    assert.equal(
      board.legalMoves().split(" ").includes(candidateMove),
      true,
      `candidate must be legal: ${candidateMove}`,
    );
    assert.match(scoreType, /^(?:cp|mate)$/, "candidate score type must be UCI");
    assert.match(score, /^-?\d+$/, "candidate score must be an integer");
  }
  board.delete();
}

{
  // Chess x Checkers: mandatory multi-jump, king capture stops mid-chain,
  // promotion ends turn, reserves blocked when any capture exists.
  const start = new ffish.Board("crossboard-checkers");
  assert.deepEqual(
    start.legalMoves().split(" ").sort(),
    ["b6a5", "b6c5", "d6c5", "d6e5", "f6e5", "f6g5", "h6g5"],
    "checkers must open with the 7 diagonal forward steps",
  );
  const move = start.bestMove(2, 0, 20);
  assert.ok(move, "checkers search must produce a move");
  assert.equal(start.legalMoves().split(" ").includes(move), true);
  start.delete();

  // Multi-jump chain with rank-1 promotion + reserve blocked by forced capture
  const chain = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/2m5/3P4/8/3P4/4K3[m] b - - 0 1",
  );
  assert.deepEqual(
    chain.legalMoves().split(" ").sort(),
    ["c5e3c1b", "c5e3c1n", "c5e3c1q", "c5e3c1r", "c5e3c1z"],
    "forced multi-jump must require continuation and promote on rank 1",
  );
  // SAN must preserve intermediate landings and promotion suffixes distinctly
  const sanQ = chain.sanMove("c5e3c1q");
  const sanN = chain.sanMove("c5e3c1n");
  assert.notEqual(sanQ, sanN, "multi-jump SAN must distinguish promotion choices");
  assert.equal(chain.pushSan(sanN), true);
  assert.equal(chain.moveStack(), "c5e3c1n", "moveStack must preserve jump direction after turn flips");
  assert.equal(
    chain.fen(),
    "8/8/8/8/8/8/8/2n1K3[m] w - - 0 2",
    "pushSan must apply the chosen jump promotion",
  );
  chain.pop();
  assert.equal(
    chain.fen(),
    "8/8/8/2m5/3P4/8/3P4/4K3[m] b - - 0 1",
    "pop after multi-jump promotion must restore the position",
  );
  const jumpCandidates = chain.candidateMoves(2, 0, 4).split("\n");
  assert.ok(jumpCandidates.length >= 1);
  for (const row of jumpCandidates) {
    const [u] = row.split(" ");
    assert.equal(chain.legalMoves().split(" ").includes(u), true);
  }
  assert.equal(chain.push("c5e3c1q"), true);
  assert.equal(
    chain.fen(),
    "8/8/8/8/8/8/8/2q1K3[m] w - - 0 2",
    "multi-jump must remove every jumped piece and promote at destination",
  );
  chain.delete();

  const loop = new ffish.Board(
    "crossboard-checkers",
    "7K/8/8/8/1P1P4/z7/1P1P4/8[m] b - - 0 1",
  );
  const original = loop.fen();
  const routes = ["a3c1e3c5a3", "a3c5e3c1a3"];
  assert.deepEqual(loop.legalMoves().split(" ").sort(), routes);
  assert.ok(routes.includes(loop.bestMove(3, 0, 20)));
  for (const route of routes) {
    assert.equal(loop.pushSan(loop.sanMove(route)), true);
    assert.equal(loop.moveStack(), route);
    assert.equal(loop.fen(), "7K/8/8/8/8/z7/8/8[m] w - - 0 2");
    loop.pop();
    assert.equal(loop.fen(), original);
  }
  loop.delete();

  const crown = new ffish.Board(
    "crossboard-checkers",
    "7K/8/1m1m1m2/8/1m1m1m2/8/1m1m1m2/Z7[] w - - 0 1",
  );
  const longest = "a1c3e1g3e5c3a5c7e5g7";
  assert.ok(crown.legalMoves().includes("h8g8"), "Chess may decline a jump");
  assert.ok(crown.legalMoves().split(" ").includes("a1c3e5g7"), "no longest-chain rule");
  assert.equal(crown.push("a1c3e1"), false);
  assert.equal(crown.push(longest), true);
  assert.equal(crown.moveStack(), longest);
  assert.equal(crown.fen(), "7K/6Z1/8/8/8/8/8/8[] b - - 0 1");
  crown.pop();
  assert.ok(crown.legalMoves().split(" ").includes(longest));
  crown.delete();

  const royal = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/8/4P3/8/2K5/1z6[] b - - 0 1",
  );
  assert.equal(royal.legalMoves(), "b1d3", "backward royal jump is mandatory and ends the chain");
  assert.ok(royal.push("b1d3"));
  assert.equal(royal.legalMoves(), "");
  royal.delete();

  const promotedLoop = new ffish.Board(
    "crossboard-checkers",
    "8/1mPm4/6m1/1m1m4/8/8/8/7K[] w - - 0 1",
  );
  assert.ok(promotedLoop.push("c7c8z"));
  assert.ok(promotedLoop.push("g6h5"));
  const beforeLoop = promotedLoop.fen();
  assert.ok(promotedLoop.push("c8a6c4e6c8"), "returning to rank 8 cannot promote again");
  assert.equal(promotedLoop.fen(), "2Z5/8/8/7m/8/8/8/7K[] b - - 0 2");
  promotedLoop.pop();
  assert.equal(promotedLoop.fen(), beforeLoop);
  promotedLoop.delete();

  const pawn = new ffish.Board(
    "crossboard-checkers",
    "8/P7/8/8/8/8/1m6/7K[] w - - 0 1",
  );
  assert.equal(pawn.push("a7a8z"), true);
  assert.equal(pawn.push("b2a1z"), true);
  assert.ok(pawn.legalMoves().split(" ").includes("a8b7"));
  pawn.delete();

  // Jumping the chess king stops immediately without promoting on rank 1,
  // and moveStack() remains accurate after turn flips.
  const kingJump = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/8/8/2m5/1K6/8[] b - - 0 1",
  );
  assert.deepEqual(
    kingJump.legalMoves().split(" "),
    ["c3a1"],
    "jumping the chess king on rank 1 must end immediately without promoting",
  );
  assert.equal(kingJump.push("c3a1"), true);
  assert.equal(kingJump.moveStack(), "c3a1", "moveStack must not invert jump direction on opponent turn");
  assert.equal(kingJump.legalMoves(), "", "capturing the chess king ends the game");
  kingJump.delete();

  // Jumping the chess king mid-chain stops even when another hop is available
  const kingMid = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/2m5/3K4/8/3P4/8[] b - - 0 1",
  );
  assert.deepEqual(
    kingMid.legalMoves().split(" "),
    ["c5e3"],
    "jumping the chess king must end the chain immediately without continuing",
  );
  kingMid.delete();

  // Branching 3-hop routes with distinct diamond paths
  const threeHop = new ffish.Board(
    "crossboard-checkers",
    "8/3m4/2P1P3/8/2P1P3/8/2P1P3/4K3[] b - - 0 1",
  );
  const threeMoves = threeHop.legalMoves().split(" ");
  assert.ok(threeMoves.includes("d7b5d3b1q"));
  assert.ok(threeMoves.includes("d7f5d3b1q"));
  assert.ok(threeMoves.includes("d7b5d3f1q"));
  assert.ok(threeMoves.includes("d7f5d3f1q"));
  assert.notEqual(
    threeHop.sanMove("d7b5d3b1q"),
    threeHop.sanMove("d7f5d3b1q"),
    "SAN must distinguish diamond jump routes",
  );
  threeHop.delete();

  // Jump undo preserves promoted-piece metadata (Q~)
  const promoUndo = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/2m5/3Q~4/8/8/4K3[] b - - 0 1",
  );
  const origPromoFen = promoUndo.fen(true);
  assert.equal(promoUndo.push("c5e3"), true);
  promoUndo.pop();
  assert.equal(
    promoUndo.fen(true),
    origPromoFen,
    "pop after jumping a promoted piece must restore promoted metadata",
  );
  promoUndo.delete();

  // Mandatory promoted-piece capture for Checkers vs optional capture for Chess
  const promotedCap = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/8/3q4/3P4/8/4K3[] b - - 0 1",
  );
  assert.deepEqual(
    promotedCap.legalMoves().split(" "),
    ["d4d3"],
    "promoted checkers pieces must also obey mandatory capture",
  );
  promotedCap.delete();

  const chessOpt = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/2m5/3P4/8/8/4K3[] w - - 0 1",
  );
  const chessMoves = new Set(chessOpt.legalMoves().split(" "));
  assert.equal(chessMoves.has("d4c5"), true);
  assert.equal(chessMoves.has("d4d5"), true, "chess captures must remain optional");
  chessOpt.delete();

  // Quiescence must recognize no-move loss when last checker is captured without reserves,
  // but NOT when a playable reserve remains.
  const wipe = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/8/8/2m5/1K6/8[] w - - 0 1",
  );
  const wipeTop = wipe.candidateMoves(1, 0, 1).split("\n")[0];
  assert.equal(wipeTop, "b2c3 mate 1", "capturing the last checker with no reserves must score as mate in 1 at depth 1");
  wipe.delete();

  const wipeWithReserve = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/8/8/2m5/1K6/8[m] w - - 0 1",
  );
  const reserveTop = wipeWithReserve.candidateMoves(1, 0, 1).split("\n")[0];
  assert.equal(
    reserveTop.includes(" mate "),
    false,
    "capturing the last board checker when a playable reserve remains is not mate",
  );
  wipeWithReserve.delete();

  // Quiescence must also recognize immobility for mixed armies (e.g. boxed-in promoted bishop + blocked checker)
  const mixedStalemate = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/8/8/8/1m6/b2K4[] w - - 0 1",
  );
  const mixedTop = mixedStalemate.candidateMoves(1, 0, 1).split("\n")[0];
  assert.equal(
    mixedTop,
    "d1c1 mate 1",
    "immobilizing a mixed checkers army with a promoted piece must score as mate in 1 at depth 1",
  );
  mixedStalemate.delete();

  // Reserve drop allowed when no capture is available, restricted to ranks 5-8 dark squares
  const reserve = new ffish.Board(
    "crossboard-checkers",
    "8/8/8/8/8/8/8/4K3[m] b - - 0 1",
  );
  const reserveMoves = new Set(reserve.legalMoves().split(" "));
  assert.equal(reserveMoves.size, 16, "16 dark squares on ranks 5-8 accept reserve drops");
  assert.equal(reserveMoves.has("M@a5"), true);
  assert.equal(reserveMoves.has("M@b5"), false);
  assert.equal(reserveMoves.has("M@a3"), false);
  reserve.delete();

  // Regression: customPiece25 capacity must remain intact
  ffish.loadVariantConfig(`
[custom25-test:chess]
customPiece25 = w:W
startFen = 4k3/8/8/8/4W3/8/8/4K3 w - - 0 1
`);
  const custom25 = new ffish.Board("custom25-test");
  assert.equal(
    custom25.legalMoves().split(" ").includes("e4e5"),
    true,
    "customPiece25 must remain usable",
  );
  custom25.delete();

  // 4-hop jumps on 9x9 (Shogi x Checkers) and 9x10 (Xiangqi x Checkers)
  ffish.loadVariantConfig(`
[fourhop-shogi:fairy]
maxRank = 9
maxFile = 9
pieceToCharTable = -
king = -
commoner = k
shogiPawn = f
gold = g
rook = r
customPiece1 = m:mfF
checkerJumpTypes = m
pieceDrops = true
capturesToHand = true
capturesToHandWhite = true
capturesToHandBlack = false
capturesToHandAsWhite = m:f r:f
dropRegionWhite = *2 *3 *4 *5 *6 *7 *8
dropRegionBlack = -
dropNoDoubled = f
promotedPieceType = f:g
promotionRegionWhite = *7 *8 *9
promotionRegionBlack = *1
pawnPromotionRegionBlack = *1
promotionPawnTypesWhite = -
promotionPawnTypesBlack = m
promotionPieceTypesBlack = r
mandatoryPawnPromotion = true
mustCaptureWhite = false
mustCaptureBlack = true
extinctionValue = loss
extinctionPieceTypesWhite = k
extinctionPieceTypesBlack = -
extinctionPieceCount = 0
stalemateValue = loss
startFen = m1m1m1m1m/1m1m1m1m1/m1m1m1m1m/9/9/9/9/9/4K4[] b - - 0 1

[fourhop-xiangqi:fairy]
maxRank = 10
maxFile = 9
pieceToCharTable = -
king = -
wazir = x
horse = j
cannon = c
rook = r
customPiece1 = m:mfF
checkerJumpTypes = m
mobilityRegionWhiteWazir = d1 e1 f1 d2 e2 f2 d3 e3 f3
promotionRegionBlack = *1
pawnPromotionRegionBlack = *1
promotionPawnTypesWhite = -
promotionPawnTypesBlack = m
promotionPieceTypesBlack = r
mandatoryPawnPromotion = true
mustCaptureWhite = false
mustCaptureBlack = true
extinctionValue = loss
extinctionPieceTypesWhite = x
extinctionPieceTypesBlack = -
extinctionPieceCount = 0
stalemateValue = loss
startFen = 1m1m1m1m1/m1m1m1m1m/1m1m1m1m1/9/9/9/9/1C5C1/9/1J2X2J1[] b - - 0 1

[asymmetric-king-test:fairy]
maxRank = 10
maxFile = 9
pieceToCharTable = -
king = k
kingTypeWhite = king
kingTypeBlack = wazir
pawn = p
knight = n
bishop = b
rook = r
queen = q
horse = j
cannon = c
elephant = e
fers = v
soldier = w
soldierPromotionRank = 6
mobilityRegionBlackKing = d8 e8 f8 d9 e9 f9 d10 e10 f10
mobilityRegionBlackFers = d8 e8 f8 d9 e9 f9 d10 e10 f10
mobilityRegionBlackElephant = *6 *7 *8 *9 *10
doubleStep = true
doubleStepRegionWhite = *2
doubleStepRegionBlack = -
enPassantRegion = -
promotionRegionWhite = *10
pawnPromotionRegionWhite = *10
promotionPawnTypesWhite = p
promotionPieceTypesWhite = qrbn
mandatoryPawnPromotion = true
castling = true
castlingRank = 1
castlingKingFile = e
castlingKingsideFile = g
castlingQueensideFile = c
castlingRookKingsideFile = h
castlingRookQueensideFile = a
flyingGeneral = false
chasingRule = none
stalemateValue = loss
startFen = rjevkvejr/9/1c5c1/w1w1w1w1w/9/9/9/9/PPPPPPPPP/RNBQKBNR1 w KQ - 0 1

[asymmetric-king-draw:asymmetric-king-test]
stalemateValue = draw
`);

  // 9x9 four-hop jump chain + push/pop + moveStack + SAN
  const fourShogi = new ffish.Board(
    "fourhop-shogi",
    "m8/1F7/9/3F5/9/5F3/9/7F1/4K4[] b - - 0 1",
  );
  assert.deepEqual(
    fourShogi.legalMoves().split(" "),
    ["a9c7e5g3i1r"],
    "9x9 checker must complete a 4-hop jump chain with promotion",
  );
  const sanFour = fourShogi.sanMove("a9c7e5g3i1r");
  assert.equal(fourShogi.pushSan(sanFour), true);
  assert.equal(fourShogi.moveStack(), "a9c7e5g3i1r");
  assert.equal(fourShogi.fen(), "9/9/9/9/9/9/9/9/4K3r~[] w - - 0 2");
  fourShogi.pop();
  assert.equal(fourShogi.fen(), "m8/1F7/9/3F5/9/5F3/9/7F1/4K4[] b - - 0 1");
  assert.equal(
    fourShogi.push("a9c7e5g3i1R"),
    true,
    "uppercase 4-hop jump promotion must parse",
  );
  assert.equal(fourShogi.moveStack(), "a9c7e5g3i1r");
  fourShogi.delete();

  // Promoted Shogi pawn (+F) jumped and undone preserves +F metadata
  const promoShogiUndo = new ffish.Board(
    "fourhop-shogi",
    "m8/1+F7/9/9/9/9/9/9/4K4[] b - - 0 1",
  );
  const origShogiPromo = promoShogiUndo.fen(true);
  assert.equal(promoShogiUndo.push("a9c7"), true);
  promoShogiUndo.pop();
  assert.equal(
    promoShogiUndo.fen(true),
    origShogiPromo,
    "pop after jumping a promoted shogi pawn must restore +F metadata",
  );
  promoShogiUndo.delete();

  // 9x10 four-hop jump chains (from rank 9 promoting, and from rank 10 landing on rank 2)
  const fourXq = new ffish.Board(
    "fourhop-xiangqi",
    "9/m8/1C7/9/3J5/9/5J3/9/7C1/4X4[] b - - 0 1",
  );
  assert.deepEqual(
    fourXq.legalMoves().split(" "),
    ["a9c7e5g3i1r"],
    "9x10 checker must complete a 4-hop jump chain with promotion",
  );
  fourXq.delete();

  const rank10Jump = new ffish.Board(
    "fourhop-xiangqi",
    "m8/1C7/9/3J5/9/5J3/9/7C1/9/4X4[] b - - 0 1",
  );
  assert.deepEqual(
    rank10Jump.legalMoves().split(" "),
    ["a10c8e6g4i2"],
    "9x10 checker starting on rank 10 must complete a 4-hop jump chain",
  );
  assert.equal(rank10Jump.push("a10c8e6g4i2"), true);
  assert.equal(rank10Jump.moveStack(), "a10c8e6g4i2");
  rank10Jump.delete();

  // Per-color kingType: White king moves 8 ways, Black general moves 4 ways in palace
  const asymWhite = new ffish.Board(
    "asymmetric-king-test",
    "9/4k4/9/9/9/9/9/9/4K4/9[] w - - 0 1",
  );
  assert.equal(
    asymWhite.legalMoves().split(" ").length,
    8,
    "White king must have 8 moves on open squares",
  );
  asymWhite.delete();

  const asymBlack = new ffish.Board(
    "asymmetric-king-test",
    "9/4k4/9/9/9/9/9/9/4K4/9[] b - - 0 1",
  );
  assert.deepEqual(
    asymBlack.legalMoves().split(" ").sort(),
    ["e9d9", "e9e10", "e9e8", "e9f9"],
    "Black general must have only 4 orthogonal palace moves",
  );
  asymBlack.delete();

  // Palace-edge movement: general on d10 can only step to e10 and d9
  const palaceEdge = new ffish.Board(
    "asymmetric-king-test",
    "3k5/9/9/9/9/9/9/9/4K4/9[] b - - 0 1",
  );
  assert.deepEqual(
    palaceEdge.legalMoves().split(" ").sort(),
    ["d10d9", "d10e10"],
    "Black general on palace corner must have only 2 orthogonal moves",
  );
  palaceEdge.delete();

  // Diagonal king adjacency: White 8-way king can check Black 4-way general diagonally,
  // while orthogonal adjacency inside the palace is illegal
  const diagCheck = new ffish.Board(
    "asymmetric-king-test",
    "9/9/4k4/9/4K4/9/9/9/9/9[] w - - 0 1",
  );
  assert.equal(
    diagCheck.legalMoves().split(" ").includes("e6d7"),
    true,
    "diagonal step checking Black general must be legal",
  );
  assert.equal(
    diagCheck.push("e6d7"),
    true,
    "White king may step diagonally adjacent to Black general",
  );
  assert.equal(
    diagCheck.isCheck(),
    true,
    "White 8-way king on d7 checks Black 4-way general on e8",
  );
  diagCheck.delete();

  const orthoIllegal = new ffish.Board(
    "asymmetric-king-test",
    "9/4k4/9/4K4/9/9/9/9/9/9[] w - - 0 1",
  );
  assert.equal(
    orthoIllegal.push("e7e8"),
    false,
    "White king must not step orthogonally adjacent to Black general inside palace",
  );
  orthoIllegal.delete();

  // Asymmetric FEN validation: reject mutually attacking royals and side-not-to-move in check,
  // while accepting a legal one-way diagonal check by White's king
  assert.equal(
    ffish.validateFen(
      "9/4k4/4K4/9/9/9/9/9/9/9 w - - 0 1",
      "asymmetric-king-test",
    ),
    -9,
    "mutually attacking orthogonal royals inside palace must fail FEN validation",
  );
  assert.equal(
    ffish.validateFen(
      "9/9/4k4/3K5/9/9/9/9/9/9 w - - 0 1",
      "asymmetric-king-test",
    ),
    -9,
    "White-to-move position where White king already attacks Black general must fail FEN validation",
  );
  assert.equal(
    ffish.validateFen(
      "9/9/4k4/3K5/9/9/9/9/9/9 b - - 0 1",
      "asymmetric-king-test",
    ),
    1,
    "Black-to-move position with White king diagonally checking Black general must pass FEN validation",
  );

  // Asymmetric insufficient material: White 8-way king can mate Black palace general (even with stalemate=draw),
  // whereas Black's lone palace general cannot mate or stalemate White's unrestricted king
  for (const variant of ["asymmetric-king-test", "asymmetric-king-draw"]) {
    const loneRoyals = new ffish.Board(
      variant,
      "3k5/9/4K4/9/9/9/9/9/9/9[] w - - 0 1",
    );
    assert.equal(
      loneRoyals.hasInsufficientMaterial(true),
      false,
      `${variant}: White 8-way king has sufficient material to mate Black palace general`,
    );
    assert.equal(
      loneRoyals.hasInsufficientMaterial(false),
      true,
      `${variant}: Black lone palace general has insufficient material against White king`,
    );
    // Search must also find the direct diagonal king checkmate e8e9 (mate in 1)
    const mateLines = loneRoyals.candidateMoves(2, 0, 1).trim();
    assert.equal(
      mateLines,
      "e8e9 mate 1",
      `${variant}: search must find lone-king diagonal mate e8e9`,
    );
    loneRoyals.delete();
  }

  // Rank-10 uppercase pawn promotion parsing (even-length 6-char UCI like e9e10Q)
  // and rejection of malformed trailing '=' after promotion piece
  const rank10Promo = new ffish.Board(
    "asymmetric-king-test",
    "9/3kP4/9/9/9/9/9/9/9/4K4[] w - - 0 1",
  );
  assert.equal(
    rank10Promo.push("e9e10q="),
    false,
    "malformed trailing '=' after promotion piece must be rejected",
  );
  assert.equal(
    rank10Promo.push("e9e10Q"),
    true,
    "uppercase rank-10 pawn promotion must parse",
  );
  assert.equal(rank10Promo.moveStack(), "e9e10q");
  assert.equal(
    rank10Promo.fen().split(" ")[0].startsWith("4Q"),
    true,
    "rank-10 promotion must place Queen on e10",
  );
  rank10Promo.delete();
}

// Extra promotions share the Shogi zone, including mandatory promotion.
// A Shogi piece that becomes a Chess pawn cannot promote twice.
ffish.loadVariantConfig(`
[crossboard-shared:crossboard-pure]
sharedPromotionTypesBlack = qrbnp
promotionRegionWhite = -
promotionPieceTypesWhite = qrbnsg

[crossboard-shared-men:fourhop-shogi]
sharedPromotionTypesWhite = m
promotionPawnTypesWhite = m
pawnPromotionRegionWhite = *8 *9
promotionPieceTypesWhite = r

[crossboard-wide-crown:crossboard-checkers]
maxRank = 9
maxFile = 9
startFen = K8/1m1m1m1m1/9/1m1m1m1m1/9/1m1m1m1m1/9/1m1m1m1m1/2Z6[] w - - 0 1
capturesToHand = true
capturesToHandWhite = true
capturesToHandAsWhite = m:p

[crossboard-tall-crown:crossboard-wide-crown]
maxRank = 10
startFen = 9/K8/1m1m1m1m1/9/1m1m1m1m1/9/1m1m1m1m1/9/1m1m1m1m1/2Z6[] w - - 0 1
`);
{
  const game = new ffish.Board("crossboard-shared",
    "8k/9/9/9/9/3f5/9/9/K8[] b - - 0 1");
  const moves = game.legalMoves().split(" ");
  for (const move of ["d4d3", "d4d3+", "d4d3q", "d4d3p"])
    assert.ok(moves.includes(move), move);
  for (const move of ["d4d3p", "a1a2", "d3d2", "a2a1"])
    assert.ok(game.push(move), move);
  assert.ok(!game.legalMoves().split(" ").some(m => m.startsWith("d2d1")));
  game.delete();

  const lastRank = new ffish.Board("crossboard-shared",
    "8k/9/9/9/9/9/9/3f5/K8[] b - - 0 1");
  assert.deepEqual(lastRank.legalMoves().split(" ").filter(m => m.startsWith("d2d1")).sort(),
    ["d2d1+", "d2d1b", "d2d1n", "d2d1q", "d2d1r"]);
  lastRank.delete();
}
{
  const man = new ffish.Board("crossboard-shared-men",
    "9/9/9/2F6/9/9/9/9/K8[] w - - 0 1");
  assert.ok(man.push("c6c7m"));
  assert.match(man.fen(), /2M~6/);
  man.delete();
  const blocked = new ffish.Board("crossboard-shared-men",
    "9/9/2F6/9/9/9/9/9/K8[] w - - 0 1");
  assert.ok(!blocked.legalMoves().split(" ").includes("c7c8m"));
  blocked.delete();

  // A two-step jump may land on the last rank, but the man cannot
  // promote again, including in variants with a multi-rank zone.
  const chain = new ffish.Board("crossboard-shared-men",
    "9/3m5/9/1m7/M~8/9/9/9/K8[] w - - 0 1");
  const start = chain.fen();
  assert.deepEqual(chain.legalMoves().split(" ").filter(m => m.startsWith("a5")), ["a5c7e9"]);
  assert.ok(chain.push("a5c7e9"));
  assert.match(chain.fen(), /^4M~4.*\[FF\]/);
  chain.pop();
  assert.equal(chain.fen(), start);
  chain.delete();
  const converted = new ffish.Board("crossboard-shared-men",
    "9/9/2M~6/9/9/9/9/9/K8[] w - - 0 1");
  assert.deepEqual(converted.legalMoves().split(" ").filter(m => m.startsWith("c7")).sort(),
    ["c7b8", "c7d8"]);
  converted.delete();

  const immobile = new ffish.Board("crossboard-shared-men",
    "KM~7/FM~7/9/9/2m1m4/3F5/9/9/9[] b - - 0 1");
  assert.deepEqual(immobile.candidateMoves(1, 0, 2).trim().split("\n").sort(),
    ["c5e3 mate 1", "e5c3 mate 1"]);
  immobile.delete();
}
for (const variant of ["crossboard-wide-crown", "crossboard-tall-crown"]) {
  const wide = new ffish.Board(variant);
  const route = "c1a3c5a7c9e7c5e3g1i3g5e7g9i7g5e3c1";
  const original = wide.fen();
  assert.ok(wide.legalMoves().split(" ").includes(route));
  assert.ok(wide.push(route));
  assert.equal(wide.moveStack(), route);
  assert.match(wide.fen(), /2Z6\[P{16}\]/);
  wide.pop();
  assert.equal(wide.fen(), original);
  wide.delete();
}

console.log("crossboard WASM engine tests passed");
