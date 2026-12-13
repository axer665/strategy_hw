// Класс для работы со временем
class GameTime {
    static deltaTime = 0;
    /** Дельта с учётом ускорения модератора (онлайн); для логики игры использовать её. */
    static simDeltaTime = 0;
    static lastTime = 0;

    static update(currentTime) {
        if (this.lastTime === 0) this.lastTime = currentTime;
        this.deltaTime = currentTime - this.lastTime;
        this.lastTime = currentTime;
        const scale =
            typeof window.getEffectiveGameTimeScale === 'function' ? window.getEffectiveGameTimeScale() : 1;
        this.simDeltaTime = this.deltaTime * scale;
        gameTime += this.simDeltaTime;
    }
}
