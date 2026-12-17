function n(){let r=16.666666666666668,e=0;return{reset(){e=0},due(t){return e&&t+.5<e?!1:(e=e&&t<e+r?e+r:t+r,!0)}}}export{n as a};
