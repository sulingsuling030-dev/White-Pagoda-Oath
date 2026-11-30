import test from 'node:test';
import assert from 'node:assert/strict';
import {
    isCleanUiTheme,
    getDesktopColumnOrder,
    getPlayerVitalSpecs,
    getPlayerSocialSpecs,
    getCharCoreSpecs,
    getCharPsycheSpecs,
    getCurrentPlaceLabel,
    clampMeterPercent,
    WEATHER_LABELS,
    ZONE_NAMES,
} from './uiTheme';
import { LABELS } from '../content/labels';
import { WeatherType } from '../types';

test('theme flags and desktop column order', () => {
    assert.equal(isCleanUiTheme('TACTICAL_DARK'), true);
    assert.equal(isCleanUiTheme('RETRO_TERMINAL'), false);
    assert.equal(isCleanUiTheme('WHITE_TOWER'), false);
    assert.equal(isCleanUiTheme('DEEP_DIVE'), false);

    assert.equal(getDesktopColumnOrder('TACTICAL_DARK'), 'LOG_CENTER');
    assert.equal(getDesktopColumnOrder('RETRO_TERMINAL'), 'LOG_RIGHT');
    assert.equal(getDesktopColumnOrder('WHITE_TOWER'), 'LOG_RIGHT');
});

test('player vital specs read canonical labels and distinguish percentage stats', () => {
    const specs = getPlayerVitalSpecs({ sanity: 82, stamina: 65, empathy: 60, shielding: 40 });
    assert.deepEqual(
        specs.map(s => [s.key, s.label, s.isPercent]),
        [
            ['sanity', LABELS.player.sanity, true],
            ['stamina', LABELS.player.stamina, true],
            ['empathy', LABELS.player.empathy, false],
            ['shielding', LABELS.player.shielding, false],
        ],
    );
});

test('player social and character specs read canonical labels', () => {
    const social = getPlayerSocialSpecs({ merit: 15, cleanliness: 90 });
    assert.deepEqual(
        social.map(s => [s.key, s.label, s.value]),
        [
            ['merit', LABELS.player.merit, 15],
            ['cleanliness', LABELS.player.cleanliness, 90],
        ],
    );

    const core = getCharCoreSpecs({ pollution: 70, shielding: 55 });
    assert.deepEqual(
        core.map(c => [c.key, c.label]),
        [
            ['pollution', LABELS.characters.pollution],
            ['shielding', LABELS.characters.shielding],
        ],
    );

    const psyche = getCharPsycheSpecs({ paranoia: 20, brutality: 30, craving: 45 });
    assert.deepEqual(
        psyche.map(p => [p.key, p.label]),
        [
            ['paranoia', LABELS.characters.paranoia],
            ['brutality', LABELS.characters.brutality],
            ['craving', LABELS.characters.craving],
        ],
    );
});

test('place label, weather labels, zone names and meter clamping', () => {
    const locs = [{ id: 'TOWER_HALL', name: '白塔大厅' }];
    assert.equal(getCurrentPlaceLabel('MAP', null, locs), '区域总览');
    assert.equal(getCurrentPlaceLabel('DORM', 'DORM', locs), '个人宿舍');
    assert.equal(getCurrentPlaceLabel('LOCATION', 'TOWER_HALL', locs), '白塔大厅');
    assert.equal(WEATHER_LABELS[WeatherType.STORM], '雷暴');
    assert.equal(ZONE_NAMES.WHITE_CORE, '核心枢纽');

    assert.equal(clampMeterPercent(-5), 0);
    assert.equal(clampMeterPercent(150), 100);
    assert.equal(clampMeterPercent(45.4), 45);
});
