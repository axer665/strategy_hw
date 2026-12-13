<?php

declare(strict_types=1);

use App\Core\App;
use App\Auth\AuthException;
use App\Auth\AuthService;
use App\Database\Db;
use App\Game\GeologistDepositService;
use App\Http\Request;
use App\Http\Response;

return static function (App $app): void {
    $app->use(function (Request $request, Response $response): bool {
        // Глобальный middleware: сюда удобно добавлять логирование.
        return true;
    });

    $app->get('/health', function (Request $request, Response $response, array $params): never {
        $response->json([
            'ok' => true,
            'method' => $request->method,
            'path' => $request->path,
            'time' => date(DATE_ATOM),
        ]);
    });

    $app->get('/game/building-level-config', function (Request $request, Response $response, array $params): never {
        try {
            $pdo = Db::connection();
            $maxStmt = $pdo->query('SELECT building_type, max_level FROM building_type_max_level ORDER BY building_type');
            $maxRows = $maxStmt ? $maxStmt->fetchAll(\PDO::FETCH_ASSOC) : [];
            $maxLevelByType = [];
            foreach ($maxRows as $row) {
                $bt = (string) ($row['building_type'] ?? '');
                if ($bt === '') {
                    continue;
                }
                $maxLevelByType[$bt] = (int) ($row['max_level'] ?? 1);
            }

            $lvlStmt = $pdo->query(
                'SELECT building_type, level, tiles_w, tiles_h, worker_move_speed, work_duration_factor, production_factor, upgrade_cost::text AS upgrade_cost, upgrade_work_ms, special_items::text AS special_items, grade
                 FROM building_level_row ORDER BY building_type, level'
            );
            $lvlRows = $lvlStmt ? $lvlStmt->fetchAll(\PDO::FETCH_ASSOC) : [];
            $levels = [];
            foreach ($lvlRows as $row) {
                $bt = (string) ($row['building_type'] ?? '');
                if ($bt === '') {
                    continue;
                }
                $lv = (int) ($row['level'] ?? 1);
                $costRaw = $row['upgrade_cost'] ?? '{}';
                $cost = \is_string($costRaw) ? json_decode($costRaw, true) : $costRaw;
                if (!\is_array($cost)) {
                    $cost = [];
                }
                if (!isset($levels[$bt])) {
                    $levels[$bt] = [];
                }
                $specRaw = $row['special_items'] ?? '{}';
                $specialItems = \is_string($specRaw) ? json_decode($specRaw, true) : $specRaw;
                if (!\is_array($specialItems)) {
                    $specialItems = [];
                }
                $normalizedSpecial = [];
                foreach ($specialItems as $itemCode => $itemDef) {
                    if (!\is_string($itemCode) || $itemCode === '' || !\is_array($itemDef)) {
                        continue;
                    }
                    $normalizedSpecial[$itemCode] = [
                        'capacity' => (int) ($itemDef['capacity'] ?? 0),
                        'craftMs' => (int) ($itemDef['craftMs'] ?? 0),
                    ];
                }
                $grade = (int) ($row['grade'] ?? 1);
                if ($grade < 1) {
                    $grade = 1;
                }
                if ($grade > 6) {
                    $grade = 6;
                }
                $levels[$bt][(string) $lv] = [
                    'tilesW' => (int) ($row['tiles_w'] ?? 2),
                    'tilesH' => (int) ($row['tiles_h'] ?? 2),
                    'workerMoveSpeed' => (float) ($row['worker_move_speed'] ?? 5),
                    'workDurationFactor' => (float) ($row['work_duration_factor'] ?? 1),
                    'productionFactor' => (float) ($row['production_factor'] ?? 1),
                    'upgradeCost' => $cost,
                    'upgradeWorkMs' => (int) ($row['upgrade_work_ms'] ?? 720000),
                    'specialItems' => $normalizedSpecial,
                    'grade' => $grade,
                ];
            }

            $response->json([
                'data' => [
                    'maxLevelByType' => $maxLevelByType,
                    'levels' => $levels,
                ],
            ]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->post('/auth/register', function (Request $request, Response $response, array $params): never {
        try {
            $email = (string) ($request->body['email'] ?? '');
            $password = (string) ($request->body['password'] ?? '');

            $service = new AuthService();
            $tokens = $service->register($email, $password);

            $response->status(201)->json([
                'message' => 'Registered successfully',
                'data' => $tokens,
            ]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->post('/auth/login', function (Request $request, Response $response, array $params): never {
        try {
            $email = (string) ($request->body['email'] ?? '');
            $password = (string) ($request->body['password'] ?? '');

            $service = new AuthService();
            $tokens = $service->login($email, $password);

            $response->json([
                'message' => 'Logged in successfully',
                'data' => $tokens,
            ]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->post('/auth/refresh', function (Request $request, Response $response, array $params): never {
        try {
            $refreshToken = (string) ($request->body['refresh_token'] ?? '');
            if ($refreshToken === '') {
                throw new AuthException('refresh_token is required', 422);
            }

            $service = new AuthService();
            $tokens = $service->refresh($refreshToken);

            $response->json([
                'message' => 'Token refreshed',
                'data' => $tokens,
            ]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->get('/auth/me', function (Request $request, Response $response, array $params): never {
        try {
            $service = new AuthService();
            $user = $service->currentUserFromRequest($request);
            $uid = (string) ($user['id'] ?? '');
            if ($uid !== '') {
                $user['roles'] = $service->roleCodesForUserId($uid);
            } else {
                $user['roles'] = [];
            }
            $response->json(['data' => $user]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->post('/auth/logout', function (Request $request, Response $response, array $params): never {
        try {
            $service = new AuthService();
            $service->logout($request);
            $response->json(['message' => 'Logged out']);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->post('/internal/offline-state', function (Request $request, Response $response, array $params): never {
        try {
            $secret = getenv('INTERNAL_API_SECRET') ?: '';
            $requestSecret = '';
            foreach ($request->headers as $headerName => $value) {
                if (strtolower($headerName) === 'x-internal-secret' && is_string($value)) {
                    $requestSecret = $value;
                    break;
                }
            }

            if ($secret === '' || !hash_equals($secret, $requestSecret)) {
                $response->status(403)->json(['error' => 'Forbidden']);
            }

            $sessionId = (string) ($request->body['session_id'] ?? '');
            $userId = (string) ($request->body['user_id'] ?? '');
            $state = $request->body['state'] ?? null;
            $reason = (string) ($request->body['reason'] ?? '');
            $disconnectedAt = (string) ($request->body['disconnected_at'] ?? '');

            if ($sessionId === '' || !is_array($state)) {
                $response->status(422)->json(['error' => 'session_id and state are required']);
            }

            $pdo = Db::connection();
            $payload = [
                'session_id' => $sessionId,
                'user_id' => $userId !== '' ? $userId : null,
                'state' => json_encode($state, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                'reason' => $reason !== '' ? $reason : null,
                'disconnected_at' => $disconnectedAt !== '' ? $disconnectedAt : null,
            ];

            if ($payload['user_id'] !== null) {
                $sql = 'INSERT INTO offline_states (session_id, user_id, state, reason, disconnected_at, "check")
                        VALUES (:session_id, :user_id, :state, :reason, :disconnected_at, 0)
                        ON CONFLICT (user_id) DO UPDATE SET
                            session_id = EXCLUDED.session_id,
                            state = EXCLUDED.state,
                            reason = EXCLUDED.reason,
                            disconnected_at = EXCLUDED.disconnected_at,
                            "check" = 0,
                            updated_at = NOW()';
            } else {
                $sql = 'INSERT INTO offline_states (session_id, user_id, state, reason, disconnected_at, "check")
                        VALUES (:session_id, :user_id, :state, :reason, :disconnected_at, 0)
                        ON CONFLICT (session_id) DO UPDATE SET
                            state = EXCLUDED.state,
                            reason = EXCLUDED.reason,
                            disconnected_at = EXCLUDED.disconnected_at,
                            "check" = 0,
                            updated_at = NOW()';
            }

            $stmt = $pdo->prepare($sql);
            $stmt->execute($payload);

            $response->json(['ok' => true]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->get('/offline-state/latest', function (Request $request, Response $response, array $params): never {
        try {
            $auth = new AuthService();
            $user = $auth->currentUserFromRequest($request);
            $userId = (string) ($user['id'] ?? '');
            if ($userId === '') {
                $response->status(401)->json(['error' => 'Unauthorized']);
            }

            $pdo = Db::connection();
            // catch_up_seconds: дельта NOW() − updated_at на сервере (без клиентского Date.now).
            $maxCatchUpSeconds = 86400 * 30;
            $stmt = $pdo->prepare(
                "SELECT session_id, state, reason, disconnected_at, updated_at,
                        LEAST(:cap, GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - updated_at))))::bigint) AS catch_up_seconds
                 FROM offline_states
                 WHERE user_id = :user_id
                 ORDER BY updated_at DESC
                 LIMIT 1"
            );
            $stmt->execute(['user_id' => $userId, 'cap' => $maxCatchUpSeconds]);
            $row = $stmt->fetch();

            if (!is_array($row)) {
                $response->json(['data' => null]);
            }

            $state = json_decode((string) $row['state'], true);
            $catchUp = isset($row['catch_up_seconds']) ? (int) $row['catch_up_seconds'] : 0;
            if ($catchUp < 0) {
                $catchUp = 0;
            }
            if ($catchUp > $maxCatchUpSeconds) {
                $catchUp = $maxCatchUpSeconds;
            }
            $response->json([
                'data' => [
                    'session_id' => $row['session_id'],
                    'reason' => $row['reason'],
                    'disconnected_at' => $row['disconnected_at'],
                    'updated_at' => $row['updated_at'],
                    'catch_up_seconds' => $catchUp,
                    'state' => is_array($state) ? $state : null,
                ],
            ]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->get('/game/specialist-types', function (Request $request, Response $response, array $params): never {
        try {
            $pdo = Db::connection();
            $stmt = $pdo->query('SELECT id, name, description FROM specialist_type ORDER BY id');
            $rows = $stmt ? $stmt->fetchAll(\PDO::FETCH_ASSOC) : [];
            $response->json(['types' => $rows]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    /** Истечение миссий геолога: в очередь — по одной залежи на завершённую миссию (якорь как на стартовой карте). */
    $runGeologistMissionExpiry = static function (\PDO $pdo, string $userId): void {
        $pdo->beginTransaction();
        try {
            $sel = $pdo->prepare(
                "SELECT id, active_mission_kind, mission_deposit_target FROM user_specialist
                 WHERE user_id = :uid AND status = 'on_mission'
                   AND mission_ends_at IS NOT NULL AND mission_ends_at <= NOW()
                 FOR UPDATE"
            );
            $sel->execute(['uid' => $userId]);
            $expired = $sel->fetchAll(\PDO::FETCH_ASSOC);

            $payloadByKind = [
                'find_sand' => [
                    'building_type' => 'sand_deposit',
                    'position' => ['x' => 5060, 'y' => 1350],
                    'maxResource' => 80,
                    'currentResource' => 80,
                ],
                'find_clay' => [
                    'building_type' => 'clay_deposit',
                    'position' => ['x' => 5380, 'y' => 2750],
                    'maxResource' => 80,
                    'currentResource' => 80,
                ],
                'find_stone' => [
                    'building_type' => 'stone_deposit',
                    'position' => ['x' => 4980, 'y' => 1750],
                    'maxResource' => 80,
                    'currentResource' => 80,
                ],
            ];

            $ins = $pdo->prepare(
                'INSERT INTO user_pending_settlement_building (user_id, payload)
                 VALUES (:uid, CAST(:payload AS jsonb))'
            );
            $markDisc = $pdo->prepare(
                'INSERT INTO user_discovered_hidden_deposit (user_id, pool_kind, anchor_x, anchor_y)
                 VALUES (CAST(:uid AS uuid), :pk, :x, :y)
                 ON CONFLICT (user_id, pool_kind, anchor_x, anchor_y) DO NOTHING'
            );
            foreach ($expired as $row) {
                $kind = (string) ($row['active_mission_kind'] ?? '');
                $payload = null;
                if (GeologistDepositService::isHiddenDepositMission($kind)) {
                    $targetRaw = $row['mission_deposit_target'] ?? null;
                    $target = null;
                    if (is_string($targetRaw) && $targetRaw !== '') {
                        $target = json_decode($targetRaw, true);
                    } elseif (is_array($targetRaw)) {
                        $target = $targetRaw;
                    }
                    if (is_array($target) && isset($target['x'], $target['y'])) {
                        $payload = GeologistDepositService::pendingFromMissionTarget($kind, [
                            'x' => (int) $target['x'],
                            'y' => (int) $target['y'],
                        ]);
                        $poolKind = GeologistDepositService::missionKindToPoolKind($kind);
                        if ($payload !== null && $poolKind !== null) {
                            $markDisc->execute([
                                'uid' => $userId,
                                'pk' => $poolKind,
                                'x' => (int) $target['x'],
                                'y' => (int) $target['y'],
                            ]);
                        }
                    }
                } elseif (isset($payloadByKind[$kind])) {
                    $payload = $payloadByKind[$kind];
                }
                if ($payload === null) {
                    continue;
                }
                $ins->execute([
                    'uid' => $userId,
                    'payload' => json_encode($payload, JSON_THROW_ON_ERROR),
                ]);
            }

            if (is_array($expired) && count($expired) > 0) {
                $upd = $pdo->prepare(
                    "UPDATE user_specialist SET
                        status = 'idle',
                        mission_ends_at = NULL,
                        active_mission_kind = NULL,
                        mission_deposit_target = NULL,
                        updated_at = NOW()
                     WHERE user_id = :uid
                       AND status = 'on_mission'
                       AND mission_ends_at IS NOT NULL
                       AND mission_ends_at <= NOW()"
                );
                $upd->execute(['uid' => $userId]);
            }

            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    };

    $drainPendingSettlementBuildings = static function (\PDO $pdo, string $userId): array {
        $del = $pdo->prepare(
            'DELETE FROM user_pending_settlement_building WHERE user_id = :uid RETURNING payload'
        );
        $del->execute(['uid' => $userId]);
        $rows = $del->fetchAll(\PDO::FETCH_ASSOC);
        $out = [];
        foreach ($rows as $r) {
            $j = json_decode((string) ($r['payload'] ?? '{}'), true);
            if (is_array($j)) {
                $out[] = $j;
            }
        }

        return $out;
    };

    $app->get('/game/pending-settlement-buildings', function (Request $request, Response $response, array $params) use ($runGeologistMissionExpiry, $drainPendingSettlementBuildings): never {
        try {
            $auth = new AuthService();
            $user = $auth->currentUserFromRequest($request);
            $userId = (string) ($user['id'] ?? '');
            if ($userId === '') {
                $response->status(401)->json(['error' => 'Unauthorized']);
            }

            $pdo = Db::connection();
            $runGeologistMissionExpiry($pdo, $userId);
            $pending = $drainPendingSettlementBuildings($pdo, $userId);

            $response->json(['pending_settlement_buildings' => $pending]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->get('/game/my-specialists', function (Request $request, Response $response, array $params) use ($runGeologistMissionExpiry, $drainPendingSettlementBuildings): never {
        try {
            $auth = new AuthService();
            $user = $auth->currentUserFromRequest($request);
            $userId = (string) ($user['id'] ?? '');
            if ($userId === '') {
                $response->status(401)->json(['error' => 'Unauthorized']);
            }

            $pdo = Db::connection();
            $runGeologistMissionExpiry($pdo, $userId);
            GeologistDepositService::reconcileAllHiddenDepositAnchors($pdo, $userId);

            $stmt = $pdo->prepare(
                'SELECT us.id, us.specialist_type_id, us.status, us.mission_ends_at,
                        CASE WHEN us.mission_ends_at IS NULL THEN NULL
                             ELSE (EXTRACT(EPOCH FROM us.mission_ends_at) * 1000)::bigint
                        END AS mission_ends_ms,
                        us.active_mission_kind, us.created_at,
                        st.name AS type_name, st.description AS type_description
                 FROM user_specialist us
                 JOIN specialist_type st ON st.id = us.specialist_type_id
                 WHERE us.user_id = :uid
                 ORDER BY us.created_at ASC'
            );
            $stmt->execute(['uid' => $userId]);
            $rows = $stmt->fetchAll(\PDO::FETCH_ASSOC);

            $pending = $drainPendingSettlementBuildings($pdo, $userId);
            $serverTimeMs = (int) round(microtime(true) * 1000);

            $response->json([
                'specialists' => $rows,
                'pending_settlement_buildings' => $pending,
                'server_time_ms' => $serverTimeMs,
            ]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->post('/game/specialists/hire', function (Request $request, Response $response, array $params) use ($runGeologistMissionExpiry): never {
        try {
            $auth = new AuthService();
            $user = $auth->currentUserFromRequest($request);
            $userId = (string) ($user['id'] ?? '');
            if ($userId === '') {
                $response->status(401)->json(['error' => 'Unauthorized']);
            }

            $body = $request->body;
            $typeId = is_array($body) ? trim((string) ($body['specialist_type_id'] ?? '')) : '';

            if ($typeId === '') {
                $response->status(422)->json(['error' => 'specialist_type_id required']);
            }

            if ($typeId !== 'geologist') {
                $response->status(400)->json(['error' => 'Этот тип специалиста пока недоступен']);
            }

            $pdo = Db::connection();
            $runGeologistMissionExpiry($pdo, $userId);

            $checkType = $pdo->prepare('SELECT 1 FROM specialist_type WHERE id = :id LIMIT 1');
            $checkType->execute(['id' => $typeId]);
            if (!$checkType->fetchColumn()) {
                $response->status(404)->json(['error' => 'Unknown specialist type']);
            }

            $cntStmt = $pdo->prepare(
                'SELECT COUNT(*)::int FROM user_specialist WHERE user_id = :uid AND specialist_type_id = :tid'
            );
            $cntStmt->execute(['uid' => $userId, 'tid' => 'geologist']);
            $cnt = (int) $cntStmt->fetchColumn();
            if ($cnt >= 3) {
                $response->status(400)->json(['error' => 'У вас уже максимум геологов (3)']);
            }

            $ins = $pdo->prepare(
                'INSERT INTO user_specialist (user_id, specialist_type_id, status, mission_ends_at)
                 VALUES (:uid, :tid, \'idle\', NULL)
                 RETURNING id, specialist_type_id, status, mission_ends_at, created_at'
            );
            $ins->execute(['uid' => $userId, 'tid' => $typeId]);
            $row = $ins->fetch(\PDO::FETCH_ASSOC);
            if (!is_array($row)) {
                $response->status(500)->json(['error' => 'Could not hire specialist']);
            }

            $response->json(['ok' => true, 'specialist' => $row]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->post('/game/specialists/mission-start', function (Request $request, Response $response, array $params) use ($runGeologistMissionExpiry): never {
        try {
            $auth = new AuthService();
            $user = $auth->currentUserFromRequest($request);
            $userId = (string) ($user['id'] ?? '');
            if ($userId === '') {
                $response->status(401)->json(['error' => 'Unauthorized']);
            }

            $body = $request->body;
            $sid = is_array($body) ? trim((string) ($body['specialist_id'] ?? '')) : '';
            if ($sid === '' || !preg_match('/^[0-9a-fA-F-]{36}$/', $sid)) {
                $response->status(422)->json(['error' => 'specialist_id (UUID) required']);
            }

            $missionKind = is_array($body) ? trim((string) ($body['mission_kind'] ?? '')) : '';
            $missionSeconds = [
                'find_sand' => 600,
                'find_clay' => 720,
                'find_stone' => 900,
                'find_copper' => 1200,
                'find_tin' => 1500,
            ];
            if ($missionKind === '' || !isset($missionSeconds[$missionKind])) {
                $response->status(422)->json([
                    'error' => 'mission_kind: find_sand | find_clay | find_stone | find_copper | find_tin',
                ]);
            }

            $pdo = Db::connection();
            $runGeologistMissionExpiry($pdo, $userId);

            if (GeologistDepositService::isHiddenDepositMission($missionKind)) {
                $missionErr = GeologistDepositService::validateMissionStart($pdo, $userId, $missionKind);
                if ($missionErr !== null) {
                    $response->status(400)->json(['error' => $missionErr]);
                }
            }

            $sel = $pdo->prepare(
                'SELECT id, specialist_type_id, status, mission_ends_at
                 FROM user_specialist
                 WHERE id = CAST(:id AS uuid) AND user_id = :uid
                 LIMIT 1'
            );
            $sel->execute(['id' => $sid, 'uid' => $userId]);
            $spec = $sel->fetch(\PDO::FETCH_ASSOC);
            if (!is_array($spec)) {
                $response->status(404)->json(['error' => 'Specialist not found']);
            }

            if (($spec['specialist_type_id'] ?? '') !== 'geologist') {
                $response->status(400)->json(['error' => 'Миссии пока только для геолога']);
            }
            if (($spec['status'] ?? '') !== 'idle') {
                $response->status(400)->json(['error' => 'Специалист занят']);
            }

            $secs = (int) $missionSeconds[$missionKind];
            $depositTargetJson = null;
            if (GeologistDepositService::isHiddenDepositMission($missionKind)) {
                $target = GeologistDepositService::pickMissionTarget($pdo, $userId, $missionKind);
                if ($target === null) {
                    $response->status(400)->json(['error' => 'Нет доступных залежей для этой миссии']);
                }
                $depositTargetJson = json_encode($target, JSON_THROW_ON_ERROR);
            }
            $upd = $pdo->prepare(
                "UPDATE user_specialist
                 SET status = 'on_mission',
                     active_mission_kind = :mk,
                     mission_ends_at = NOW() + (CAST(:secs AS int) * INTERVAL '1 second'),
                     mission_deposit_target = CAST(:target AS jsonb),
                     updated_at = NOW()
                 WHERE id = CAST(:id AS uuid) AND user_id = :uid
                 RETURNING id, specialist_type_id, status, mission_ends_at, active_mission_kind"
            );
            $upd->execute([
                'id' => $sid,
                'uid' => $userId,
                'mk' => $missionKind,
                'secs' => $secs,
                'target' => $depositTargetJson,
            ]);
            $out = $upd->fetch(\PDO::FETCH_ASSOC);
            if (!is_array($out)) {
                $response->status(500)->json(['error' => 'Could not start mission']);
            }

            $response->json(['ok' => true, 'specialist' => $out]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->post('/game/hidden-deposit/reconcile', function (Request $request, Response $response, array $params): never {
        try {
            $auth = new AuthService();
            $user = $auth->currentUserFromRequest($request);
            $userId = (string) ($user['id'] ?? '');
            if ($userId === '') {
                $response->status(401)->json(['error' => 'Unauthorized']);
            }

            $pdo = Db::connection();
            GeologistDepositService::reconcileAllHiddenDepositAnchors($pdo, $userId);

            $response->json(['ok' => true]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });

    $app->post('/game/hidden-deposit/release', function (Request $request, Response $response, array $params): never {
        try {
            $auth = new AuthService();
            $user = $auth->currentUserFromRequest($request);
            $userId = (string) ($user['id'] ?? '');
            if ($userId === '') {
                $response->status(401)->json(['error' => 'Unauthorized']);
            }

            $body = $request->body;
            if (!is_array($body)) {
                $response->status(422)->json(['error' => 'JSON body required']);
            }
            $poolKind = trim((string) ($body['pool_kind'] ?? ''));
            if ($poolKind !== 'copper' && $poolKind !== 'tin') {
                $response->status(422)->json(['error' => 'pool_kind: copper | tin']);
            }
            $x = (int) ($body['anchor_x'] ?? 0);
            $y = (int) ($body['anchor_y'] ?? 0);

            $pdo = Db::connection();
            GeologistDepositService::releaseDiscoveredAnchor($pdo, $userId, $poolKind, $x, $y);

            $response->json(['ok' => true]);
        } catch (AuthException $exception) {
            $response->status($exception->status())->json(['error' => $exception->getMessage()]);
        } catch (\Throwable $exception) {
            $response->status(500)->json(['error' => 'Internal server error']);
        }
    });
};
