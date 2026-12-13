<?php

declare(strict_types=1);

namespace App\Game;

use PDO;

/**
 * Скрытые залежи меди/олова: выбор цели миссии геолога, лимиты по открытым регионам.
 */
final class GeologistDepositService
{
    private const REGION_ROWS = 2;
    private const REGION_COLS = 3;
    private const NAV_CELL = 25;
    private const MAP_WIDTH = 501;
    private const MAP_HEIGHT = 501;

    /** @var array<string, list<array{x:int,y:int,regionKey:string}>> */
    private const HIDDEN_POOLS = [
        'copper' => [
            ['x' => 4985, 'y' => 2055, 'regionKey' => '0,1'],
            ['x' => 5590, 'y' => 3143, 'regionKey' => '0,1'],
        ],
        'tin' => [
            ['x' => 5165, 'y' => 2765, 'regionKey' => '0,1'],
        ],
    ];

    /** @var array<string, string> */
    private const MISSION_TO_POOL = [
        'find_copper' => 'copper',
        'find_tin' => 'tin',
    ];

    /** @var array<string, string> */
    private const POOL_TO_BUILDING = [
        'copper' => 'copper_deposit',
        'tin' => 'tin_deposit',
    ];

    private const DEPOSIT_CAPACITY = 80;

    private const ANCHOR_MATCH_TOLERANCE = 12.75;

    /** Шахта 3×3 перекрывает якорь 1×1 залежи — допуск до центра шахты. */
    private const MINE_ANCHOR_TOLERANCE = 75.0;

    public static function missionKindToPoolKind(string $missionKind): ?string
    {
        return self::MISSION_TO_POOL[$missionKind] ?? null;
    }

    public static function isHiddenDepositMission(string $missionKind): bool
    {
        return isset(self::MISSION_TO_POOL[$missionKind]);
    }

    /**
     * @return list<string>
     */
    public static function loadUnlockedRegionKeys(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            'SELECT state FROM offline_states WHERE user_id = :uid ORDER BY updated_at DESC LIMIT 1'
        );
        $stmt->execute(['uid' => $userId]);
        $raw = $stmt->fetchColumn();
        if (!is_string($raw) || $raw === '') {
            return ['0,2', '0,1'];
        }
        $state = json_decode($raw, true);
        if (!is_array($state)) {
            return ['0,2', '0,1'];
        }
        $world = $state['world'] ?? null;
        if (!is_array($world)) {
            return ['0,2', '0,1'];
        }
        $keys = $world['unlockedRegionKeys'] ?? null;
        if (!is_array($keys) || count($keys) === 0) {
            return ['0,2', '0,1'];
        }
        $out = [];
        foreach ($keys as $k) {
            if (is_string($k) && $k !== '') {
                $out[] = $k;
            }
        }

        return count($out) > 0 ? array_values(array_unique($out)) : ['0,2', '0,1'];
    }

    /**
     * @return list<array{x:int,y:int}>
     */
    public static function loadDiscoveredAnchors(PDO $pdo, string $userId, string $poolKind): array
    {
        $stmt = $pdo->prepare(
            'SELECT anchor_x, anchor_y FROM user_discovered_hidden_deposit
             WHERE user_id = CAST(:uid AS uuid) AND pool_kind = :pk'
        );
        $stmt->execute(['uid' => $userId, 'pk' => $poolKind]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $out = [];
        foreach ($rows as $row) {
            if (!is_array($row)) {
                continue;
            }
            $out[] = [
                'x' => (int) ($row['anchor_x'] ?? 0),
                'y' => (int) ($row['anchor_y'] ?? 0),
            ];
        }

        return $out;
    }

    public static function markDiscovered(PDO $pdo, string $userId, string $poolKind, int $x, int $y): void
    {
        $ins = $pdo->prepare(
            'INSERT INTO user_discovered_hidden_deposit (user_id, pool_kind, anchor_x, anchor_y)
             VALUES (CAST(:uid AS uuid), :pk, :x, :y)
             ON CONFLICT (user_id, pool_kind, anchor_x, anchor_y) DO NOTHING'
        );
        $ins->execute(['uid' => $userId, 'pk' => $poolKind, 'x' => $x, 'y' => $y]);
    }

    public static function releaseDiscoveredAnchor(PDO $pdo, string $userId, string $poolKind, int $x, int $y): void
    {
        $del = $pdo->prepare(
            'DELETE FROM user_discovered_hidden_deposit
             WHERE user_id = CAST(:uid AS uuid) AND pool_kind = :pk AND anchor_x = :x AND anchor_y = :y'
        );
        $del->execute(['uid' => $userId, 'pk' => $poolKind, 'x' => $x, 'y' => $y]);
    }

    /**
     * Удаляет из БД якоря, по которым залежь уже не лежит на карте (шахта снесена, залежь исчерпана и т.п.).
     */
    public static function reconcileDiscoveredAnchors(PDO $pdo, string $userId, string $poolKind): void
    {
        $buildingType = self::POOL_TO_BUILDING[$poolKind] ?? null;
        if ($buildingType === null) {
            return;
        }
        $occupied = self::collectOccupiedPoolAnchorKeys($pdo, $userId, $poolKind, $buildingType);
        foreach (self::loadDiscoveredAnchors($pdo, $userId, $poolKind) as $d) {
            $ak = self::anchorKey((int) $d['x'], (int) $d['y']);
            if (!isset($occupied[$ak])) {
                self::releaseDiscoveredAnchor($pdo, $userId, $poolKind, (int) $d['x'], (int) $d['y']);
            }
        }
    }

    /**
     * Сверка меди и олова — для игроков, у которых шахты уже снесены, а записи в БД остались.
     */
    public static function reconcileAllHiddenDepositAnchors(PDO $pdo, string $userId): void
    {
        self::reconcileDiscoveredAnchors($pdo, $userId, 'copper');
        self::reconcileDiscoveredAnchors($pdo, $userId, 'tin');
    }

    /**
     * @return array<string, true> anchorKey => true
     */
    private static function collectOccupiedPoolAnchorKeys(
        PDO $pdo,
        string $userId,
        string $poolKind,
        string $buildingType
    ): array {
        $pool = self::HIDDEN_POOLS[$poolKind] ?? [];
        if (count($pool) === 0) {
            return [];
        }
        $positions = self::loadDepositWorldPositions($pdo, $userId, $buildingType);
        $occupied = [];
        foreach ($pool as $entry) {
            $px = (int) ($entry['x'] ?? 0);
            $py = (int) ($entry['y'] ?? 0);
            foreach ($positions as $pos) {
                if (self::positionsNear($px, $py, (int) $pos['x'], (int) $pos['y'])) {
                    $occupied[self::anchorKey($px, $py)] = true;
                    break;
                }
            }
        }

        $mineType = $poolKind === 'copper' ? 'copper_mine' : 'tin_mine';
        $reserveKey = $poolKind === 'copper' ? 'copperMineReserve' : 'tinMineReserve';
        $state = self::loadLatestSnapshotState($pdo, $userId);
        if (is_array($state)) {
            foreach (self::extractMinePositionsOccupyingPool($state, $mineType, $reserveKey) as $pos) {
                foreach ($pool as $entry) {
                    $px = (int) ($entry['x'] ?? 0);
                    $py = (int) ($entry['y'] ?? 0);
                    if (self::positionsNear($px, $py, (int) $pos['x'], (int) $pos['y'], self::MINE_ANCHOR_TOLERANCE)) {
                        $occupied[self::anchorKey($px, $py)] = true;
                    }
                }
            }
        }

        return $occupied;
    }

    /**
     * Шахта и стройплощадка шахты (type = copper_mine/tin_mine, underConstruction + *MineReserve).
     *
     * @return list<array{x:int,y:int}>
     */
    private static function extractMinePositionsOccupyingPool(array $state, string $mineType, string $reserveKey): array
    {
        $list = $state['buildings'] ?? null;
        if (!is_array($list)) {
            return [];
        }
        $out = [];
        foreach ($list as $b) {
            if (!is_array($b) || ($b['type'] ?? '') !== $mineType) {
                continue;
            }
            $pos = $b['position'] ?? null;
            if (!is_array($pos) || !isset($pos['x'], $pos['y'])) {
                continue;
            }
            $hasReserve = isset($b[$reserveKey]) && is_array($b[$reserveKey]);
            $underConstruction = !empty($b['underConstruction']);
            if ($hasReserve || $underConstruction) {
                $out[] = [
                    'x' => (int) round((float) $pos['x']),
                    'y' => (int) round((float) $pos['y']),
                ];
                continue;
            }
            $remKey = $reserveKey === 'copperMineReserve' ? 'copperDepositRemaining' : 'tinDepositRemaining';
            $rem = $b[$remKey] ?? null;
            if (is_numeric($rem) && (float) $rem <= 0) {
                continue;
            }
            $out[] = [
                'x' => (int) round((float) $pos['x']),
                'y' => (int) round((float) $pos['y']),
            ];
        }

        return $out;
    }

    /**
     * @return list<array{x:int,y:int}>
     */
    private static function loadDepositWorldPositions(PDO $pdo, string $userId, string $buildingType): array
    {
        $out = [];
        $state = self::loadLatestSnapshotState($pdo, $userId);
        if (is_array($state)) {
            $out = array_merge($out, self::extractBuildingPositions($state, $buildingType));
        }
        $out = array_merge($out, self::loadPendingDepositPositions($pdo, $userId, $buildingType));

        return $out;
    }

    /**
     * @return array<string, mixed>|null
     */
    private static function loadLatestSnapshotState(PDO $pdo, string $userId): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT state FROM offline_states WHERE user_id = :uid ORDER BY updated_at DESC LIMIT 1'
        );
        $stmt->execute(['uid' => $userId]);
        $raw = $stmt->fetchColumn();
        if (!is_string($raw) || $raw === '') {
            return null;
        }
        $state = json_decode($raw, true);

        return is_array($state) ? $state : null;
    }

    /**
     * @param array<string, mixed> $state
     * @return list<array{x:int,y:int}>
     */
    private static function extractBuildingPositions(array $state, string $buildingType): array
    {
        $list = $state['buildings'] ?? null;
        if (!is_array($list)) {
            return [];
        }
        $out = [];
        foreach ($list as $b) {
            if (!is_array($b) || ($b['type'] ?? '') !== $buildingType) {
                continue;
            }
            $pos = $b['position'] ?? null;
            if (!is_array($pos)) {
                continue;
            }
            $x = $pos['x'] ?? null;
            $y = $pos['y'] ?? null;
            if (!is_numeric($x) || !is_numeric($y)) {
                continue;
            }
            $resKey = $buildingType === 'copper_deposit' ? 'copper' : 'tin';
            $cur = $b['currentResource'] ?? null;
            if (!is_numeric($cur) && isset($b['storage']) && is_array($b['storage'])) {
                $cur = $b['storage'][$resKey] ?? null;
            }
            if (is_numeric($cur) && (float) $cur <= 0) {
                continue;
            }
            $out[] = ['x' => (int) round((float) $x), 'y' => (int) round((float) $y)];
        }

        return $out;
    }

    /**
     * @return list<array{x:int,y:int}>
     */
    private static function loadPendingDepositPositions(PDO $pdo, string $userId, string $buildingType): array
    {
        $stmt = $pdo->prepare(
            'SELECT payload FROM user_pending_settlement_building WHERE user_id = CAST(:uid AS uuid)'
        );
        $stmt->execute(['uid' => $userId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $out = [];
        foreach ($rows as $row) {
            if (!is_array($row)) {
                continue;
            }
            $j = json_decode((string) ($row['payload'] ?? '{}'), true);
            if (!is_array($j) || ($j['building_type'] ?? '') !== $buildingType) {
                continue;
            }
            $pos = $j['position'] ?? null;
            if (!is_array($pos) || !isset($pos['x'], $pos['y'])) {
                continue;
            }
            $out[] = ['x' => (int) $pos['x'], 'y' => (int) $pos['y']];
        }

        return $out;
    }

    /**
     * @return list<array{x:int,y:int}>
     */
    private static function extractBuildingPositionsByType(array $state, string $buildingType): array
    {
        $list = $state['buildings'] ?? null;
        if (!is_array($list)) {
            return [];
        }
        $out = [];
        foreach ($list as $b) {
            if (!is_array($b) || ($b['type'] ?? '') !== $buildingType) {
                continue;
            }
            $pos = $b['position'] ?? null;
            if (!is_array($pos) || !isset($pos['x'], $pos['y'])) {
                continue;
            }
            $out[] = [
                'x' => (int) round((float) $pos['x']),
                'y' => (int) round((float) $pos['y']),
            ];
        }

        return $out;
    }

    private static function positionsNear(int $ax, int $ay, int $bx, int $by, float $tol = self::ANCHOR_MATCH_TOLERANCE): bool
    {
        return abs($ax - $bx) < $tol && abs($ay - $by) < $tol;
    }

    public static function countOccupiedHiddenPoolAnchors(PDO $pdo, string $userId, string $poolKind): int
    {
        $buildingType = self::POOL_TO_BUILDING[$poolKind] ?? null;
        if ($buildingType === null) {
            return 0;
        }

        return count(self::collectOccupiedPoolAnchorKeys($pdo, $userId, $poolKind, $buildingType));
    }

    public static function getMaxDiscoverableCount(string $poolKind, int $unlockedRegionCount): int
    {
        $pool = self::HIDDEN_POOLS[$poolKind] ?? [];
        $poolLen = count($pool);
        if ($poolLen <= 0) {
            return 0;
        }
        $totalRegions = self::REGION_ROWS * self::REGION_COLS;
        $unlocked = max(1, $unlockedRegionCount);
        $ratio = min(1.0, max(0.0, $unlocked / $totalRegions));
        $scaled = (int) ceil($ratio * $poolLen);

        return min($poolLen, max(1, $scaled));
    }

    /**
     * @param list<string> $unlockedKeys
     * @param array<string, true> $occupiedAnchorKeys
     * @return list<array{x:int,y:int,regionKey:string}>
     */
    public static function listEligibleTargets(string $poolKind, array $unlockedKeys, array $occupiedAnchorKeys): array
    {
        $pool = self::HIDDEN_POOLS[$poolKind] ?? [];
        if (count($pool) === 0) {
            return [];
        }
        $maxDisc = self::getMaxDiscoverableCount($poolKind, count($unlockedKeys));
        if (count($occupiedAnchorKeys) >= $maxDisc) {
            return [];
        }
        $unlockedSet = array_flip($unlockedKeys);
        $out = [];
        foreach ($pool as $entry) {
            $rk = (string) ($entry['regionKey'] ?? '');
            if ($rk === '' || !isset($unlockedSet[$rk])) {
                continue;
            }
            $ak = self::anchorKey((int) $entry['x'], (int) $entry['y']);
            if (isset($occupiedAnchorKeys[$ak])) {
                continue;
            }
            $out[] = $entry;
        }

        return $out;
    }

    /**
     * @param list<array{x:int,y:int,regionKey:string}> $eligible
     * @return array{x:int,y:int,regionKey:string}|null
     */
    public static function pickRandomTarget(array $eligible): ?array
    {
        if (count($eligible) === 0) {
            return null;
        }

        return $eligible[random_int(0, count($eligible) - 1)];
    }

    /**
     * @return array{building_type:string,position:array{x:int,y:int},maxResource:int,currentResource:int}|null
     */
    public static function buildPendingPayload(string $poolKind, int $x, int $y): ?array
    {
        $bt = self::POOL_TO_BUILDING[$poolKind] ?? null;
        if ($bt === null) {
            return null;
        }

        return [
            'building_type' => $bt,
            'position' => ['x' => $x, 'y' => $y],
            'maxResource' => self::DEPOSIT_CAPACITY,
            'currentResource' => self::DEPOSIT_CAPACITY,
        ];
    }

    public static function validateMissionStart(PDO $pdo, string $userId, string $missionKind): ?string
    {
        $poolKind = self::missionKindToPoolKind($missionKind);
        if ($poolKind === null) {
            return null;
        }
        self::reconcileDiscoveredAnchors($pdo, $userId, $poolKind);
        $unlocked = self::loadUnlockedRegionKeys($pdo, $userId);
        $buildingType = self::POOL_TO_BUILDING[$poolKind] ?? '';
        $occupied = self::collectOccupiedPoolAnchorKeys($pdo, $userId, $poolKind, $buildingType);
        $eligible = self::listEligibleTargets($poolKind, $unlocked, $occupied);
        if (count($eligible) > 0) {
            return null;
        }
        $maxDisc = self::getMaxDiscoverableCount($poolKind, count($unlocked));
        if (count($occupied) >= $maxDisc) {
            return 'На карте уже есть залежь, шахта или стройплощадка этого типа (лимит для текущего раскрытия карты).';
        }

        return 'Нет доступных залежей в открытых регионах.';
    }

    /**
     * @return array{x:int,y:int}|null
     */
    public static function pickMissionTarget(PDO $pdo, string $userId, string $missionKind): ?array
    {
        $poolKind = self::missionKindToPoolKind($missionKind);
        if ($poolKind === null) {
            return null;
        }
        self::reconcileDiscoveredAnchors($pdo, $userId, $poolKind);
        $unlocked = self::loadUnlockedRegionKeys($pdo, $userId);
        $buildingType = self::POOL_TO_BUILDING[$poolKind] ?? '';
        $occupied = self::collectOccupiedPoolAnchorKeys($pdo, $userId, $poolKind, $buildingType);
        $eligible = self::listEligibleTargets($poolKind, $unlocked, $occupied);
        $pick = self::pickRandomTarget($eligible);
        if ($pick === null) {
            return null;
        }

        return ['x' => $pick['x'], 'y' => $pick['y']];
    }

    /**
     * @param array{x:int,y:int}|null $target
     * @return array{building_type:string,position:array{x:int,y:int},maxResource:int,currentResource:int}|null
     */
    public static function pendingFromMissionTarget(string $missionKind, ?array $target): ?array
    {
        if ($target === null) {
            return null;
        }
        $poolKind = self::missionKindToPoolKind($missionKind);
        if ($poolKind === null) {
            return null;
        }

        return self::buildPendingPayload($poolKind, (int) $target['x'], (int) $target['y']);
    }

    private static function anchorKey(int $x, int $y): string
    {
        return $x . ':' . $y;
    }
}
