# Open source
- Three.js 0.169.0 (MIT): https://github.com/mrdoob/three.js
- Сцена использует TubeGeometry / CatmullRomCurve3 и подход к объёмному пути из официального примера: https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_extrude_splines.html
- RoomEnvironment (MIT), встроенный модуль Three.js, даёт процедурное освещение и отражения.
- Motion 15.0.3 (MIT): https://github.com/motiondivision/motion ; https://motion.dev/docs/animate. Вступительное проявление текста.
- Подход общей шкалы прокрутки: https://motion.dev/docs/three#scroll ; https://examples.motion.dev/js/three-scroll. Прогресс рассчитывается по фактической позиции секций.
- Геометрия кардиограммы, её переходы, палитра и софтверная проекция трёхмерной сетки написаны специально для Ритма. Никаких видео или изображений с чужого сайта, платных API или удалённых ассетов.
- В папке npm-notices — лицензии библиотек (также оставлены исходные уведомления прошлых версий). Шрифты Onest и Rubik имеют лицензии OFL в assets/fonts.

## Pulse 0.6
Кардиограмма создана в Blender 4.3.2 через bpy: модель, материалы, освещение, рендеры и экспорт glTF. Сайт использует её реальные вершины и нормали. Программный рендерер и WebGL-просмотр используют одну и ту же сетку. Blender, Three.js (MIT), Motion (MIT). Ссылки:
- https://www.blender.org/
- https://github.com/mrdoob/three.js
- https://motion.dev/
