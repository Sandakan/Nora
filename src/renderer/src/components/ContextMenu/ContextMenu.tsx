import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import {
  cancelHoverContextMenuClose,
  scheduleHoverContextMenuClose
} from '@renderer/other/contextMenuHoverController';
import { store } from '@renderer/store/store';
import { useSelector } from '@tanstack/react-store';
/* eslint-disable jsx-a11y/click-events-have-key-events */
import {
  memo,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from 'react';

import ContextMenuDataItem from './ContextMenuDataItem';
import ContextMenuItem from './ContextMenuItem';

const ContextMenu = memo(() => {
  const contextMenuData = useSelector(store, (state) => state.contextMenuData);
  const { updateContextMenuData } = useContext(AppUpdateContext);

  const { isVisible, menuItems, data, isHoverTriggered } = contextMenuData;

  const contextMenuRef = useRef(null as null | HTMLDivElement);
  const [dimensions, setDimensions] = useState({
    width: 0,
    height: 0,
    positionX: 0,
    positionY: 0,
    transformOrigin: 'top left'
  });

  const contextMenuStyles: CSSProperties = {};
  contextMenuStyles['--position-x'] = `${dimensions.positionX}px`;
  contextMenuStyles['--position-y'] = `${dimensions.positionY}px`;
  contextMenuStyles['--transform-origin'] = `${dimensions.transformOrigin}`;

  useLayoutEffect(() => {
    const { pageX, pageY } = contextMenuData;

    if (contextMenuRef.current) {
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      const menuHeight = contextMenuRef.current.clientHeight;
      const menuWidth = contextMenuRef.current.clientWidth;
      // console.log('viewportHeight', viewportHeight, 'viewportWidth', viewportWidth, 'menuHeight', menuHeight, 'menuWidth', menuWidth, 'pageX', pageX, 'pageY', pageY);

      setDimensions({
        width: menuWidth,
        height: menuHeight,
        positionX: pageX + menuWidth > viewportWidth ? pageX - menuWidth : pageX,
        positionY:
          pageY + menuHeight > viewportHeight
            ? pageY -
              menuHeight +
              // ? 40px get added to stop the context menu from reaching the title-bar.
              // ? Height of the title bar is  40px (2.5rem).
              (pageY - menuHeight > 40 ? 0 : Math.abs(pageY - menuHeight) + 40)
            : pageY,
        transformOrigin: `${
          pageY + menuHeight > viewportHeight ? 'bottom' : 'top'
        } ${pageX + menuWidth > viewportWidth ? 'right' : 'left'}`
      });
    }
  }, [contextMenuData]);

  const contextMenuItems = useMemo(
    () =>
      menuItems
        .filter((menuItem) => !menuItem.isDisabled)
        .map((menuItem, index) => {
          if (menuItem.isContextMenuItemSeperator)
            return (
              <div
                key={index}
                role="separator"
                className="context-menu-item-seperator float-right my-2 h-[1px] w-[95%] bg-[hsla(0deg,0%,57%,0.5)]"
              />
            );
          return (
            <ContextMenuItem
              key={menuItem.label}
              label={menuItem.label}
              iconName={menuItem.iconName}
              iconClassName={menuItem.iconClassName}
              handlerFunction={menuItem.handlerFunction}
            />
          );
        }),
    [menuItems]
  );
  return (
    <div
      className={`context-menu invisible scale-75 opacity-0 ${
        isVisible ? 'visible! scale-100! opacity-100!' : ''
      } ${
        !data && 'pt-2'
      } bg-context-menu-background/90 text-font-color-black dark:bg-dark-context-menu-background/90 dark:text-font-color-white absolute z-50 h-fit w-fit min-w-[15rem] origin-top-left overflow-hidden overflow-y-auto rounded-lg pt-1 pb-1 shadow-[10px_0px_53px_0px_rgba(0,0,0,0.22)] backdrop-blur-md transition-[opacity,scale,transform,visibility,width,height]!`}
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={() => {
        if (isHoverTriggered) cancelHoverContextMenuClose();
      }}
      onMouseLeave={() => {
        if (isHoverTriggered) {
          scheduleHoverContextMenuClose(150, () => updateContextMenuData(false));
        }
      }}
      style={{
        top: dimensions.positionY,
        left: dimensions.positionX,
        // transform: `translate(${dimensions.positionX}px,${dimensions.positionY}px)`,
        transformOrigin: dimensions.transformOrigin
      }}
      ref={contextMenuRef}
      tabIndex={isVisible ? 0 : -1}
      role="menu"
    >
      {data && <ContextMenuDataItem data={data} />}
      {contextMenuItems}
    </div>
  );
});

ContextMenu.displayName = 'ContextMenu';
export default ContextMenu;
