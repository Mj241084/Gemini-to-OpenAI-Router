import * as classic from "./views.js";
import * as rich from "./richViews.js";

export const pickViews = (isRich) => (isRich ? rich : classic);
