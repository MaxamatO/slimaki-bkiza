// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Wirtualne wyscigi slimakow
contract SnailRaceBetting {
    enum State {
        None,
        Open,
        Closed,
        Settled,
        Cancelled
    }

    struct Round {
        State state;
        bytes32 commitment;
        uint256 totalPool;
        uint256 prizePool;
        uint256 commission;
        uint256 winner;
        uint256 refundAt;
        uint256 claimedStake;
        uint256 paidOut;
        bool commissionClaimed;
        string[] snails;
        uint256[] snailPools;
    }

    struct Bet {
        uint256 snailId;
        uint256 amount;
        bool claimed;
    }

    address public immutable organizer;
    uint256 public constant FEE_PERCENT = 5;
    uint256 public constant REVEAL_TIMEOUT = 10 minutes;
    uint256 public roundCount;

    mapping(uint256 => Round) private rounds;
    mapping(uint256 => mapping(address => Bet)) public bets;
    bool private locked;

    event RoundCreated(uint256 indexed roundId, bytes32 commitment);
    event BetPlaced(
        uint256 indexed roundId,
        address indexed player,
        uint256 snailId,
        uint256 amount
    );
    event RoundClosed(uint256 indexed roundId, uint256 refundAt);
    event RoundSettled(
        uint256 indexed roundId,
        uint256 winner,
        uint256 prizePool
    );
    event RoundCancelled(uint256 indexed roundId);
    event Claimed(
        uint256 indexed roundId,
        address indexed player,
        uint256 amount
    );
    event CommissionClaimed(uint256 indexed roundId, uint256 amount);

    modifier onlyOrganizer() {
        require(msg.sender == organizer, "Only organizer");
        _;
    }

    modifier nonReentrant() {
        require(!locked, "Reentrant call");
        locked = true;
        _;
        locked = false;
    }

    constructor() {
        organizer = 0x25475755c3EA6A4d6bB4B208F7849faD09a9F521;
    }

    function getCommitment(
        uint256 roundId,
        bytes32 secret
    ) public view returns (bytes32) {
        return
            keccak256(
                abi.encode(address(this), block.chainid, roundId, secret)
            );
    }

    function createRound(
        string[] calldata snails,
        bytes32 commitment
    ) external onlyOrganizer {
        State previous = rounds[roundCount].state;
        require(
            previous != State.Open && previous != State.Closed,
            "Finish current round"
        );
        require(
            snails.length >= 2 && snails.length <= 10,
            "Use 2 to 10 snails"
        );
        require(commitment != bytes32(0), "Empty commitment");

        Round storage round = rounds[++roundCount];
        round.state = State.Open;
        round.commitment = commitment;
        for (uint256 i = 0; i < snails.length; i++) {
            require(
                bytes(snails[i]).length > 0 && bytes(snails[i]).length <= 32,
                "Invalid name"
            );
            round.snails.push(snails[i]);
            round.snailPools.push(0);
        }
        emit RoundCreated(roundCount, commitment);
    }

    function placeBet(uint256 roundId, uint256 snailId) external payable {
        Round storage round = rounds[roundId];
        require(round.state == State.Open, "Betting is not open");
        require(snailId < round.snails.length, "Unknown snail");
        require(msg.value > 0, "Send a positive stake");

        Bet storage bet = bets[roundId][msg.sender];
        require(
            bet.amount == 0 || bet.snailId == snailId,
            "Cannot change snail"
        );
        bet.snailId = snailId;
        bet.amount += msg.value;
        round.totalPool += msg.value;
        round.snailPools[snailId] += msg.value;
        emit BetPlaced(roundId, msg.sender, snailId, msg.value);
    }

    function closeRound(uint256 roundId) external onlyOrganizer {
        Round storage round = rounds[roundId];
        require(round.state == State.Open, "Round is not open");
        round.state = State.Closed;
        round.refundAt = block.timestamp + REVEAL_TIMEOUT;
        emit RoundClosed(roundId, round.refundAt);
    }

    function revealAndSettle(
        uint256 roundId,
        bytes32 secret
    ) external onlyOrganizer {
        Round storage round = rounds[roundId];
        require(round.state == State.Closed, "Close round first");
        require(block.timestamp < round.refundAt, "Reveal deadline passed");
        require(
            getCommitment(roundId, secret) == round.commitment,
            "Wrong secret"
        );
        round.winner =
            uint256(keccak256(abi.encode(secret, roundId))) %
            round.snails.length;
        round.commission = (round.totalPool * FEE_PERCENT) / 100;
        round.prizePool = round.totalPool - round.commission;
        round.state = State.Settled;
        emit RoundSettled(roundId, round.winner, round.prizePool);
    }

    function cancelExpiredRound(uint256 roundId) external {
        Round storage round = rounds[roundId];
        require(round.state == State.Closed, "Round is not closed");
        require(block.timestamp >= round.refundAt, "Deadline not reached");
        round.state = State.Cancelled;
        emit RoundCancelled(roundId);
    }

    function claim(uint256 roundId) external nonReentrant {
        Round storage round = rounds[roundId];
        Bet storage bet = bets[roundId][msg.sender];
        (uint256 weight, uint256 totalWeight, uint256 pool) = claimInfo(
            roundId,
            msg.sender
        );
        require(weight > 0, "Nothing to claim");

        uint256 amount = round.claimedStake + weight == totalWeight
            ? pool - round.paidOut
            : (pool * weight) / totalWeight;
        bet.claimed = true;
        round.claimedStake += weight;
        round.paidOut += amount;
        if (amount > 0) {
            (bool success, ) = payable(msg.sender).call{value: amount}("");
            require(success, "Payment failed");
        }
        emit Claimed(roundId, msg.sender, amount);
    }

    function claimCommission(
        uint256 roundId
    ) external onlyOrganizer nonReentrant {
        Round storage round = rounds[roundId];
        require(round.state == State.Settled, "Round is not settled");
        require(!round.commissionClaimed, "Commission already claimed");
        round.commissionClaimed = true;
        if (round.commission > 0) {
            (bool success, ) = payable(organizer).call{value: round.commission}(
                ""
            );
            require(success, "Payment failed");
        }
        emit CommissionClaimed(roundId, round.commission);
    }

    function getRound(uint256 roundId) external view returns (Round memory) {
        require(rounds[roundId].state != State.None, "Unknown round");
        return rounds[roundId];
    }

    function getOdds(
        uint256 roundId,
        uint256 snailId
    ) external view returns (uint256) {
        Round storage round = rounds[roundId];
        require(snailId < round.snails.length, "Unknown snail");
        if (round.snailPools[snailId] == 0 || round.state == State.Cancelled)
            return 0;
        uint256 netPool = round.totalPool -
            (round.totalPool * FEE_PERCENT) /
            100;
        return (netPool * 1000) / round.snailPools[snailId];
    }

    function getClaimable(
        uint256 roundId,
        address player
    ) external view returns (uint256) {
        (uint256 weight, uint256 totalWeight, uint256 pool) = claimInfo(
            roundId,
            player
        );
        if (weight == 0) return 0;
        Round storage round = rounds[roundId];
        return
            round.claimedStake + weight == totalWeight
                ? pool - round.paidOut
                : (pool * weight) / totalWeight;
    }

    function claimInfo(
        uint256 roundId,
        address player
    ) private view returns (uint256 weight, uint256 totalWeight, uint256 pool) {
        Round storage round = rounds[roundId];
        Bet storage bet = bets[roundId][player];
        if (bet.amount == 0 || bet.claimed) return (0, 0, 0);
        if (round.state == State.Cancelled)
            return (bet.amount, round.totalPool, round.totalPool);
        if (round.state != State.Settled) return (0, 0, 0);
        uint256 winningPool = round.snailPools[round.winner];
        if (winningPool == 0)
            return (bet.amount, round.totalPool, round.prizePool);
        if (bet.snailId != round.winner) return (0, 0, 0);
        return (bet.amount, winningPool, round.prizePool);
    }
}
