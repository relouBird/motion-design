import React from "react";
import {Composition} from "remotion";
import {Marche} from "./Marche";
import {Marche3D} from "./Marche3D";
import {Marche3D2} from "./Marche3D2";

export const Root = () => (
  <>
    <Composition id="Marche" component={Marche}
      durationInFrames={150} fps={30} width={1280} height={720} />
    <Composition id="Marche3D" component={Marche3D}
      durationInFrames={150} fps={30} width={1280} height={720} />
    <Composition id="Marche3D2" component={Marche3D2}
      durationInFrames={150} fps={30} width={1280} height={720} />
  </>
);
