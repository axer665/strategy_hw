// Владелец зала специалистов: пока без рабочего цикла; голод и жажда — как у остального персонала (StaffNeeds).
class SpecialistsHallOwner {
    constructor(hall) {
        this.id = Math.random().toString(36).substr(2, 10);
        this.specialistsHall = hall;
        this.state = 'idle';
        this.stateTimer = 0;
        this.facing = 's';
        this.pathWaypoints = [];
        this.staffNeedsAllowSelfFetch = true;
        this._idleDx = 0;
        this._idleDy = -12;
        this.position = new Vector2(0, 0);
        this._snapIdle();
    }

    _snapIdle() {
        const h = this.specialistsHall;
        if (!h || !h.position) return;
        const wp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(h) : h.position;
        this.position.x = wp.x + this._idleDx;
        this.position.y = wp.y + this._idleDy;
    }

    _updateFacingFromPath() {
        if (typeof updateFacingFromWaypoints === 'function') {
            updateFacingFromWaypoints(this);
            return;
        }
        if (!this.pathWaypoints || this.pathWaypoints.length === 0) return;
        const wp = this.pathWaypoints[0];
        const dx = wp.x - this.position.x;
        const dy = wp.y - this.position.y;
        const key =
            typeof worldDeltaToFacingKey === 'function'
                ? worldDeltaToFacingKey(dx, dy)
                : typeof worldDeltaToWorkerDirKey === 'function'
                  ? worldDeltaToWorkerDirKey(dx, dy)
                  : null;
        if (key) this.facing = key;
    }

    update(deltaTime) {
        const h = this.specialistsHall;
        if (!h) return;
        this._updateFacingFromPath();
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = true;
            if (StaffNeeds.tick(this, h, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }
        if (!this.staffNeedPhase) {
            this._snapIdle();
            this.pathWaypoints = [];
        }
    }

    draw(ctx) {
        const stateColor = '#4e342e';
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            drawCharacterSpriteAtWorld(ctx, 'lumberjack', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 5,
                walkPlaying: !!(this.pathWaypoints && this.pathWaypoints.length > 0)
            });
            return;
        }
        const toScreen = (wx, wy) =>
            typeof worldToScreenWithCamera === 'function' ? worldToScreenWithCamera(wx, wy) : { x: wx, y: wy };
        const pos = toScreen(this.position.x, this.position.y);
        const sc = typeof cameraScale !== 'undefined' ? cameraScale : 1;
        ctx.save();
        if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = stateColor;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 5 * sc, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}
