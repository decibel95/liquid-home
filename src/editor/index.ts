import { TAGS } from '../const';
import { LiquidHomeLightCardEditor } from './light';
import { LiquidHomeTileEditor } from './tile';
import { LiquidHomeBadgeEditor } from './badge';
import { LiquidHomeRoomEditor } from './room';
import { LiquidHomeCoverCardEditor } from './cover';
import { LiquidHomeFanCardEditor } from './fan';
import { LiquidHomeMediaCardEditor } from './media';
import { LiquidHomeSensorCardEditor } from './sensor';
import { LiquidHomeDeviceCardEditor } from './device';
import { LiquidHomeLockCardEditor } from './lock';
import { LiquidHomeAlarmCardEditor } from './alarm';
import { LiquidHomePersonCardEditor } from './person';
import { LiquidHomeChipsCardEditor } from './chips';
import { LiquidHomeHeadingCardEditor } from './heading';
import { LiquidHomeEntityCardEditor } from './entity';
import { LiquidHomeVacuumCardEditor } from './vacuum';
import { LiquidHomeMowerCardEditor } from './mower';
import { LiquidHomeValveCardEditor } from './valve';
import { LiquidHomeUpdateCardEditor } from './update';
import { LiquidHomeWeatherCardEditor } from './weather';
import { LiquidHomeCameraCardEditor } from './camera';
import { LiquidHomePictureCardEditor } from './picture';
import { LiquidHomeTodoCardEditor } from './todo';
// The climate editors (Liquid Climate's) define their own tags, guarded, after each class: the tile, badge and cluster
// editors import the dial editor; all four are defined through this module.
import { LiquidClimateCardEditor } from './climate-dial';
import { LiquidClimateTileEditor } from './climate-tile';
import { LiquidClimateBadgeEditor } from './climate-badge';
import { LiquidClimateClusterEditor } from './climate-cluster';

// Guarded: a second copy of the bundle on the page must not throw (plan 2.3).
const define = (tag: string, cls: CustomElementConstructor) => customElements.get(tag) || customElements.define(tag, cls);
define(TAGS.lightEditor, LiquidHomeLightCardEditor);
define(TAGS.tileEditor, LiquidHomeTileEditor);
define(TAGS.badgeEditor, LiquidHomeBadgeEditor);
define(TAGS.roomEditor, LiquidHomeRoomEditor);
define(TAGS.coverEditor, LiquidHomeCoverCardEditor);
define(TAGS.fanEditor, LiquidHomeFanCardEditor);
define(TAGS.mediaEditor, LiquidHomeMediaCardEditor);
define(TAGS.sensorEditor, LiquidHomeSensorCardEditor);
define(TAGS.deviceEditor, LiquidHomeDeviceCardEditor);
define(TAGS.lockEditor, LiquidHomeLockCardEditor);
define(TAGS.alarmEditor, LiquidHomeAlarmCardEditor);
define(TAGS.personEditor, LiquidHomePersonCardEditor);
define(TAGS.chipsEditor, LiquidHomeChipsCardEditor);
define(TAGS.headingEditor, LiquidHomeHeadingCardEditor);
define(TAGS.entityEditor, LiquidHomeEntityCardEditor);
define(TAGS.vacuumEditor, LiquidHomeVacuumCardEditor);
define(TAGS.mowerEditor, LiquidHomeMowerCardEditor);
define(TAGS.valveEditor, LiquidHomeValveCardEditor);
define(TAGS.updateEditor, LiquidHomeUpdateCardEditor);
define(TAGS.weatherEditor, LiquidHomeWeatherCardEditor);
define(TAGS.cameraEditor, LiquidHomeCameraCardEditor);
define(TAGS.pictureEditor, LiquidHomePictureCardEditor);
define(TAGS.todoEditor, LiquidHomeTodoCardEditor);

export { LiquidHomeLightCardEditor, LiquidHomeTileEditor, LiquidHomeBadgeEditor, LiquidHomeRoomEditor, LiquidHomeCoverCardEditor, LiquidHomeFanCardEditor, LiquidHomeMediaCardEditor, LiquidHomeSensorCardEditor, LiquidHomeDeviceCardEditor, LiquidHomeLockCardEditor, LiquidHomeAlarmCardEditor, LiquidHomePersonCardEditor, LiquidHomeChipsCardEditor, LiquidHomeHeadingCardEditor, LiquidHomeEntityCardEditor, LiquidHomeVacuumCardEditor, LiquidHomeMowerCardEditor, LiquidHomeValveCardEditor, LiquidHomeUpdateCardEditor, LiquidHomeWeatherCardEditor, LiquidHomeCameraCardEditor, LiquidHomePictureCardEditor, LiquidHomeTodoCardEditor, LiquidClimateCardEditor, LiquidClimateTileEditor, LiquidClimateBadgeEditor, LiquidClimateClusterEditor };
