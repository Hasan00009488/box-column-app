// Preview channel overlay (admin-only beta).
// This file is loaded ONLY into HTML that the Worker serves to an admin session
// with the preview channel turned on; requests for it from any other session
// are rejected by the Worker (403). Preview-only code goes here so the stable
// shell and the files normal users receive stay untouched.
(function(){
  try{
    var meta=document.querySelector('meta[name="rasin-preview-version"]');
    window.RASIN_PREVIEW_CHANNEL={active:true,version:(meta&&meta.content)||''};
    document.documentElement.setAttribute('data-channel','preview');
  }catch(e){}
})();
